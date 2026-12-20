import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const notoDir = path.resolve(root, process.env.NOTO_DIR || path.join('..', 'noto-emoji'));
const emojiTestPath = path.join(root, 'data', 'emoji-test.txt');
const outputPath = path.join(root, 'public', 'data', 'emoji-atlas.json');
const GRID = 8;
const ATLAS_DATE = '2026-12-19';

function parseNotoFilename(file) {
  const base = file.replace(/\.png$/i, '');
  let tokens;
  if (base.startsWith('emoji_u')) {
    tokens = base.slice(7).split('_');
  } else if (base.startsWith('u')) {
    tokens = base
      .slice(1)
      .split(/[-_]/)
      .map((token) => token.replace(/^u/i, ''));
  } else {
    return null;
  }
  const codepoints = tokens.map((token) => Number.parseInt(token, 16));
  if (!codepoints.length || codepoints.some((cp) => !Number.isFinite(cp))) return null;
  return codepoints;
}

function normalize(codepoints) {
  return codepoints
    .filter((cp) => cp !== 0xfe0f)
    .map((cp) => formatCodepoint(cp))
    .join('-');
}

function formatCodepoint(cp) {
  return cp.toString(16).toUpperCase().padStart(4, '0');
}

function parseEmojiTest(text) {
  const rgi = [];
  let group = '';
  let subgroup = '';
  let unicodeVersion = 'unknown';
  let testDate = 'unknown';
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('# Version: ')) unicodeVersion = line.slice(11).trim();
    else if (line.startsWith('# Date: ')) testDate = line.slice(8).trim();
    else if (line.startsWith('# group: ')) group = line.slice(9).trim();
    else if (line.startsWith('# subgroup: ')) subgroup = line.slice(12).trim();
    const match = line.match(/^([0-9A-Fa-f ]+);\s+(fully-qualified|component)\s+#\s+(\S+)\s+(.*)$/);
    if (!match) continue;
    const codepoints = match[1]
      .trim()
      .split(/\s+/)
      .map((cp) => Number.parseInt(cp, 16));
    rgi.push({
      codepoints,
      emoji: String.fromCodePoint(...codepoints),
      name: match[4].trim(),
      group,
      subgroup,
      status: match[2],
    });
  }
  return { rgi, unicodeVersion, testDate };
}

function uniqueNotoFiles(directory) {
  const files = fs
    .readdirSync(directory)
    .filter((file) => file.toLowerCase().endsWith('.png'));
  const byKey = new Map();
  let unparsed = 0;
  for (const file of files) {
    const codepoints = parseNotoFilename(file);
    if (!codepoints) {
      unparsed += 1;
      continue;
    }
    const key = normalize(codepoints);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push({ file, codepoints });
  }
  const chosen = new Map();
  for (const [key, candidates] of byKey) {
    candidates.sort((a, b) => {
      const aCanonical = a.file.startsWith('emoji_u') ? 0 : 1;
      const bCanonical = b.file.startsWith('emoji_u') ? 0 : 1;
      return aCanonical - bCanonical || a.file.length - b.file.length || a.file.localeCompare(b.file);
    });
    chosen.set(key, candidates[0]);
  }
  return { files, byKey: chosen, unparsed };
}

function downsample(png, size = GRID) {
  const { width, height, data } = png;
  const output = Buffer.alloc(size * size * 4);
  for (let oy = 0; oy < size; oy += 1) {
    const y0 = Math.floor((oy * height) / size);
    const y1 = Math.max(y0 + 1, Math.floor(((oy + 1) * height) / size));
    for (let ox = 0; ox < size; ox += 1) {
      const x0 = Math.floor((ox * width) / size);
      const x1 = Math.max(x0 + 1, Math.floor(((ox + 1) * width) / size));
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;
      let count = 0;
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const i = (y * width + x) * 4;
          const alpha = data[i + 3] / 255;
          sumR += data[i] * alpha;
          sumG += data[i + 1] * alpha;
          sumB += data[i + 2] * alpha;
          sumA += alpha;
          count += 1;
        }
      }
      const j = (oy * size + ox) * 4;
      if (sumA > 0) {
        output[j] = Math.round(sumR / sumA);
        output[j + 1] = Math.round(sumG / sumA);
        output[j + 2] = Math.round(sumB / sumA);
      }
      output[j + 3] = Math.round((sumA / count) * 255);
    }
  }
  return output;
}

function colorStats(rgba) {
  let r = 0;
  let g = 0;
  let b = 0;
  let weight = 0;
  let alphaSum = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255;
    alphaSum += a;
    if (a === 0) continue;
    r += rgba[i] * a;
    g += rgba[i + 1] * a;
    b += rgba[i + 2] * a;
    weight += a;
  }
  const count = rgba.length / 4;
  return {
    mean: weight === 0 ? [0, 0, 0] : [r / weight, g / weight, b / weight].map((v) => Math.round(v * 100) / 100),
    coverage: Math.round((alphaSum / count) * 10000) / 10000,
  };
}

function makeEntry({ file, codepoints, rgiEntry, source, notoDirName }) {
  const imagePath = path.join(notoDir, notoDirName, 'png', '128', file);
  const png = PNG.sync.read(fs.readFileSync(imagePath));
  const map = downsample(png);
  const stats = colorStats(map);
  const canonicalCodepoints = rgiEntry ? rgiEntry.codepoints : codepoints;
  return {
    emoji: rgiEntry ? rgiEntry.emoji : String.fromCodePoint(...codepoints),
    codepoints: canonicalCodepoints.map(formatCodepoint).join('-'),
    name: rgiEntry ? rgiEntry.name : 'Non-RGI glyph',
    group: rgiEntry ? rgiEntry.group : 'Other',
    subgroup: rgiEntry ? rgiEntry.subgroup : '',
    rgi: Boolean(rgiEntry),
    status: rgiEntry ? rgiEntry.status : 'non-rgi',
    candidate: Boolean(rgiEntry && rgiEntry.status === 'fully-qualified'),
    source,
    file,
    mean: stats.mean,
    coverage: stats.coverage,
    p: map.toString('base64'),
  };
}

function compareCodepoints(a, b) {
  const left = a.codepoints.split('-').map((cp) => Number.parseInt(cp, 16));
  const right = b.codepoints.split('-').map((cp) => Number.parseInt(cp, 16));
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (left[i] ?? -1) - (right[i] ?? -1);
    if (diff !== 0) return diff;
  }
  return a.file.localeCompare(b.file);
}

const emojiTest = fs.readFileSync(emojiTestPath, 'utf8');
const { rgi, unicodeVersion, testDate } = parseEmojiTest(emojiTest);
const rgiByKey = new Map(rgi.map((entry) => [normalize(entry.codepoints), entry]));

const twoD = uniqueNotoFiles(path.join(notoDir, '2D', 'png', '128'));
const threeD = uniqueNotoFiles(path.join(notoDir, '3D', 'png', '128'));
const entries = [];
const coveredRgi = new Set();

for (const [key, candidate] of twoD.byKey) {
  const rgiEntry = rgiByKey.get(key);
  if (rgiEntry) coveredRgi.add(key);
  entries.push(
    makeEntry({
      file: candidate.file,
      codepoints: candidate.codepoints,
      rgiEntry,
      source: '2D',
      notoDirName: '2D',
    }),
  );
}

let threeDFlagCount = 0;
const missing = [];
for (const [key, rgiEntry] of rgiByKey) {
  if (coveredRgi.has(key)) continue;
  const candidate = threeD.byKey.get(key);
  if (!candidate) {
    missing.push(`${rgiEntry.emoji} ${rgiEntry.name}`);
    continue;
  }
  threeDFlagCount += 1;
  entries.push(
    makeEntry({
      file: candidate.file,
      codepoints: candidate.codepoints,
      rgiEntry,
      source: '3D',
      notoDirName: '3D',
    }),
  );
}

if (missing.length) {
  throw new Error(`Missing Noto art for ${missing.length} RGI emoji: ${missing.slice(0, 10).join(', ')}`);
}

entries.sort(compareCodepoints);
const nonRgiCount = entries.filter((entry) => !entry.rgi).length;
const rgiCount = entries.length - nonRgiCount;
const candidateCount = entries.filter((entry) => entry.candidate).length;
const componentCount = entries.filter((entry) => entry.status === 'component').length;
const atlas = {
  meta: {
    name: 'Emoji Atlas',
    version: 1,
    generated: ATLAS_DATE,
    grid: GRID,
    pixelsPerEmoji: GRID * GRID,
    unicodeVersion,
    emojiTestDate: testDate,
    entryCount: entries.length,
    rgiCount,
    candidateCount,
    componentCount,
    nonRgiCount,
    source: {
      repository: 'https://github.com/googlefonts/noto-emoji',
      primary: '2D/png/128 (Noto Color Emoji / Android artwork)',
      flagFallback: '3D/png/128 (published Noto flag artwork)',
      sequenceData: 'https://unicode.org/Public/emoji/latest/emoji-test.txt',
    },
    counts: {
      twoDFiles: twoD.files.length,
      twoDUnique: twoD.byKey.size,
      twoDUnparsed: twoD.unparsed,
      threeDFiles: threeD.files.length,
      threeDUnique: threeD.byKey.size,
      threeDFlagFallback: threeDFlagCount,
    },
    matching: {
      metric: 'CIEDE2000',
      space: 'CIELAB D65',
      score: '0.6 * dMean + 0.4 * dProfile',
      tieBreak: 'ascending codepoint sequence, then source filename',
    },
  },
  emojis: entries,
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(atlas)}\n`);
console.log(
  `Built ${entries.length} emoji maps (${candidateCount} candidates, ${componentCount} components, ` +
    `${nonRgiCount} non-RGI) from ` +
    `${twoD.byKey.size} unique 2D images and ${threeDFlagCount} 3D flag fallbacks.`,
);
console.log(`Wrote ${outputPath} (${(fs.statSync(outputPath).size / 1024 / 1024).toFixed(2)} MB).`);
