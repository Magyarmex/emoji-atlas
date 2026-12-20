import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const atlasPath = path.join(root, 'public/data/emoji-atlas.json');
const emojiTestPath = path.join(root, 'data/emoji-test.txt');

function normalize(codepoints) {
  return codepoints
    .split('-')
    .map((cp) => cp.toUpperCase())
    .filter((cp) => cp !== 'FE0F')
    .join('-');
}

function parseRgi() {
  const rgi = [];
  for (const line of fs.readFileSync(emojiTestPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([0-9A-Fa-f ]+);\s+(fully-qualified|component)\s+#\s+(\S+)\s+(.*)$/);
    if (!match) continue;
    const cps = match[1].trim().split(/\s+/).map((cp) => cp.toUpperCase());
    rgi.push({
      codepoints: cps.join('-'),
      emoji: match[3],
      name: match[4],
    });
  }
  return rgi;
}

let atlas;
test('atlas file exists', () => {
  assert.ok(fs.existsSync(atlasPath), 'build the atlas with npm run build:atlas');
  atlas = JSON.parse(fs.readFileSync(atlasPath, 'utf8'));
});

test('atlas is an 8x8 / 64-pixel atlas covering every RGI emoji', () => {
  assert.ok(atlas, 'atlas was not loaded');
  assert.equal(atlas.meta.grid, 8);
  assert.equal(atlas.meta.pixelsPerEmoji, 64);
  assert.equal(atlas.meta.entryCount, 4012);
  assert.equal(atlas.meta.rgiCount, 3972);
  assert.equal(atlas.meta.candidateCount, 3963);
  assert.equal(atlas.meta.componentCount, 9);
  assert.equal(atlas.meta.nonRgiCount, 40);
  assert.equal(atlas.emojis.length, atlas.meta.entryCount);

  const rgi = atlas.emojis.filter((entry) => entry.rgi);
  assert.equal(rgi.length, atlas.meta.rgiCount);
  const candidates = atlas.emojis.filter((entry) => entry.candidate);
  assert.equal(candidates.length, atlas.meta.candidateCount);
  assert.equal(candidates.every((entry) => entry.status === 'fully-qualified'), true);

  for (const entry of atlas.emojis) {
    assert.equal(typeof entry.emoji, 'string');
    assert.ok(entry.emoji.length > 0, `missing emoji for ${entry.file}`);
    assert.equal(typeof entry.codepoints, 'string');
    assert.match(entry.p, /^[A-Za-z0-9+/]+={0,2}$/);
    assert.equal(Buffer.from(entry.p, 'base64').length, 256, `${entry.emoji} is not 64 RGBA pixels`);
    assert.equal(entry.mean.length, 3);
    for (const channel of entry.mean) {
      assert.ok(Number.isFinite(channel) && channel >= 0 && channel <= 255);
    }
    assert.ok(entry.coverage >= 0 && entry.coverage <= 1);
  }
});

test('every Unicode RGI sequence has a matching rgi entry', () => {
  assert.ok(atlas, 'atlas was not loaded');
  const have = new Set(
    atlas.emojis
      .filter((entry) => entry.rgi)
      .map((entry) => normalize(entry.codepoints)),
  );
  const rgi = parseRgi();
  assert.equal(rgi.length, atlas.meta.rgiCount);
  const missing = rgi.filter((entry) => !have.has(normalize(entry.codepoints)));
  assert.deepEqual(missing, []);
});

test('known emoji are present with the canonical string and plausible mean color', () => {
  assert.ok(atlas, 'atlas was not loaded');
  const byCp = new Map(atlas.emojis.map((entry) => [entry.codepoints, entry]));
  assert.equal(byCp.get('1F600')?.emoji, '😀');
  assert.equal(byCp.get('2764-FE0F')?.emoji, '❤️');
  assert.equal(byCp.get('1F1FA-1F1F8')?.emoji, '🇺🇸');
  assert.equal(byCp.get('1F468-200D-1F4BB')?.emoji, '👨‍💻');

  const redHeart = byCp.get('2764-FE0F');
  assert.ok(redHeart, 'red heart missing');
  assert.ok(redHeart.mean[0] > redHeart.mean[1], 'red heart mean should be red-dominant');
  assert.ok(redHeart.mean[0] > redHeart.mean[2], 'red heart mean should be red-dominant');

  const flag = byCp.get('1F1FA-1F1F8');
  assert.equal(flag.rgi, true);
  assert.equal(flag.source, '3D');
});

test('atlas entries are sorted by codepoint sequence', () => {
  assert.ok(atlas, 'atlas was not loaded');
  const numeric = atlas.emojis.map((entry) =>
    entry.codepoints.split('-').map((cp) => Number.parseInt(cp, 16)),
  );
  for (let i = 1; i < numeric.length; i += 1) {
    const prev = numeric[i - 1];
    const next = numeric[i];
    let order = 0;
    for (let j = 0; j < Math.max(prev.length, next.length) && order === 0; j += 1) {
      order = (prev[j] ?? -1) - (next[j] ?? -1);
    }
    assert.ok(order <= 0, `entries ${i - 1} and ${i} are out of order`);
  }
});
