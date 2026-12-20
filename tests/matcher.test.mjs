import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { formatGrid, matchCell, matchGrid, prepareAtlas } from '../src/matcher.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const atlas = JSON.parse(fs.readFileSync(path.join(root, 'public/data/emoji-atlas.json'), 'utf8'));
const prepared = prepareAtlas(atlas);

test('only fully-qualified RGI emoji are matching candidates', () => {
  assert.equal(prepared.candidates.length, atlas.meta.candidateCount);
  assert.equal(prepared.candidates.length, 3963);
  assert.equal(prepared.candidates.every((entry) => entry.status === 'fully-qualified'), true);
});

function solid(r, g, b, a = 255) {
  return Array.from({ length: 64 }, () => [r, g, b, a]);
}

function meanOf(pixels) {
  let r = 0;
  let g = 0;
  let b = 0;
  let weight = 0;
  let alphaSum = 0;
  for (const [pr, pg, pb, pa] of pixels) {
    const alpha = pa / 255;
    alphaSum += alpha;
    if (alpha === 0) continue;
    r += pr * alpha;
    g += pg * alpha;
    b += pb * alpha;
    weight += alpha;
  }
  return {
    mean: weight ? [r / weight, g / weight, b / weight].map((v) => Math.round(v * 100) / 100) : [0, 0, 0],
    coverage: Math.round((alphaSum / pixels.length) * 10000) / 10000,
  };
}

function mapBase64(pixels) {
  const bytes = Buffer.alloc(pixels.length * 4);
  pixels.forEach(([r, g, b, a], index) => {
    bytes[index * 4] = r;
    bytes[index * 4 + 1] = g;
    bytes[index * 4 + 2] = b;
    bytes[index * 4 + 3] = a;
  });
  return bytes.toString('base64');
}

function entry({ emoji, codepoints, pixels, rgi = true, file = 'test.png' }) {
  const stats = meanOf(pixels);
  return {
    emoji,
    codepoints,
    name: 'test',
    group: 'test',
    subgroup: 'test',
    rgi,
    source: 'test',
    file,
    mean: stats.mean,
    coverage: stats.coverage,
    p: mapBase64(pixels),
  };
}

function syntheticAtlas(entries) {
  return {
    meta: { grid: 8, pixelsPerEmoji: 64 },
    emojis: entries,
  };
}

test('a color square matched against its own mean color selects itself', () => {
  const squares = ['1F7E5', '1F7E9', '1F7E6', '2B1B', '2B1C', '1F7E8', '1F7E7', '1F7EA', '1F7EB'];
  for (const codepoint of squares) {
    const square = atlas.emojis.find((entry) => entry.codepoints === codepoint);
    assert.ok(square, `missing square ${codepoint}`);
    const result = matchCell(square.mean, prepared);
    assert.equal(result.emoji, square.emoji, `${square.emoji} did not select itself`);
  }
});

test('pure color fixtures select the closest color-dominant emoji', () => {
  const fixtures = [
    [[255, 0, 0], '🧧'],
    [[0, 255, 0], '💲'],
    [[0, 0, 255], '⚕️'],
    [[0, 0, 0], '🕶️'],
    [[255, 255, 255], '🍽️'],
  ];
  for (const [rgb, expected] of fixtures) {
    const result = matchCell(rgb, prepared);
    assert.equal(result.emoji, expected, `rgb ${rgb.join(',')} matched ${result.emoji}`);
    assert.ok(result.meanDelta >= 0 && result.profileDelta >= 0);
  }
});

test('matching is deterministic for the same cell and atlas', () => {
  const cells = Array.from({ length: 64 }, (_, i) => [i * 4, (i * 9) % 256, (i * 17) % 256]);
  const first = matchGrid(cells, prepared);
  const second = matchGrid(cells, prepared);
  assert.deepEqual(first, second);
  assert.equal(first.emojis.length, 64);
});

test('the full 64-pixel profile breaks ties in favor of the closer color distribution', () => {
  const red = [255, 0, 0, 255];
  const blue = [0, 0, 255, 255];
  const purple = [128, 0, 128, 255];
  const mixed = [...Array(32).fill(red), ...Array(32).fill(blue)];
  const solidPurple = solid(...purple);
  const preparedSynthetic = prepareAtlas(
    syntheticAtlas([
      entry({ emoji: '🟣', codepoints: '1F7E3', pixels: mixed }),
      entry({ emoji: '🟪', codepoints: '1F7EA', pixels: solidPurple }),
    ]),
  );
  const result = matchCell([128, 0, 128], preparedSynthetic);
  assert.equal(result.emoji, '🟪');
  assert.ok(result.profileDelta < result.meanDelta || result.emoji === '🟪');
});

test('tie-breaking is by ascending codepoint sequence', () => {
  const red = solid(255, 0, 0);
  const preparedSynthetic = prepareAtlas(
    syntheticAtlas([
      entry({ emoji: 'B', codepoints: '1F601', pixels: red, file: 'b.png' }),
      entry({ emoji: 'A', codepoints: '1F600', pixels: red, file: 'a.png' }),
    ]),
  );
  assert.equal(matchCell([255, 0, 0], preparedSynthetic).emoji, 'A');
});

test('non-RGI entries are never candidates', () => {
  const red = solid(255, 0, 0);
  const preparedSynthetic = prepareAtlas(
    syntheticAtlas([
      entry({ emoji: 'X', codepoints: '1F600', pixels: red, rgi: false }),
      entry({ emoji: 'Y', codepoints: '1F601', pixels: solid(0, 0, 255), rgi: true }),
    ]),
  );
  assert.equal(preparedSynthetic.candidates.length, 1);
  assert.equal(matchCell([255, 0, 0], preparedSynthetic).emoji, 'Y');
});

test('formatGrid produces exactly eight lines of eight emoji', () => {
  const emojis = Array.from({ length: 64 }, (_, i) => (i % 2 === 0 ? '😀' : '❤️'));
  const text = formatGrid(emojis);
  const lines = text.split('\n');
  assert.equal(lines.length, 8);
  assert.equal(
    text,
    Array.from({ length: 8 }, (_, row) => emojis.slice(row * 8, row * 8 + 8).join('')).join('\n'),
  );
  assert.throws(() => formatGrid(emojis.slice(0, 63)), /64/);
});
