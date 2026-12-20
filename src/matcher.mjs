import { deltaE00, srgbToLab } from './color.mjs';

export const GRID_SIZE = 8;
export const CELL_COUNT = GRID_SIZE * GRID_SIZE;
export const MEAN_WEIGHT = 0.6;
export const PROFILE_WEIGHT = 0.4;

function decodeBase64(value) {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(value, 'base64'));
  }
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function compareEntries(a, b) {
  const left = a.codepoints.split('-').map((cp) => Number.parseInt(cp, 16));
  const right = b.codepoints.split('-').map((cp) => Number.parseInt(cp, 16));
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (left[i] ?? -1) - (right[i] ?? -1);
    if (diff !== 0) return diff;
  }
  return a.file.localeCompare(b.file);
}

function paletteFromMap(map) {
  const weights = new Map();
  for (let i = 0; i < map.length; i += 4) {
    const alpha = map[i + 3];
    if (alpha === 0) continue;
    const key = (map[i] << 16) | (map[i + 1] << 8) | map[i + 2];
    weights.set(key, (weights.get(key) ?? 0) + alpha / 255);
  }
  let total = 0;
  const palette = [];
  for (const [key, weight] of weights) {
    total += weight;
    palette.push({
      lab: srgbToLab([(key >> 16) & 255, (key >> 8) & 255, key & 255]),
      weight,
    });
  }
  return { palette, total };
}

export function prepareAtlas(atlas) {
  const candidates = [];
  for (const entry of atlas.emojis) {
    if (!entry.rgi || entry.candidate === false || entry.status === 'component') continue;
    const map = decodeBase64(entry.p);
    if (map.length !== CELL_COUNT * 4) {
      throw new Error(`Atlas entry ${entry.emoji} has ${map.length} map bytes; expected 256`);
    }
    const { palette, total } = paletteFromMap(map);
    if (total === 0) continue;
    candidates.push({
      ...entry,
      meanLab: srgbToLab(entry.mean),
      palette,
      paletteWeight: total,
    });
  }
  candidates.sort(compareEntries);
  return { meta: atlas.meta, candidates };
}

export function matchCell(rgb, prepared) {
  const cellLab = srgbToLab(rgb);
  let best = null;
  for (const candidate of prepared.candidates) {
    const meanDelta = deltaE00(cellLab, candidate.meanLab);
    let profileSum = 0;
    for (const pixel of candidate.palette) {
      profileSum += pixel.weight * deltaE00(cellLab, pixel.lab);
    }
    const profileDelta = profileSum / candidate.paletteWeight;
    const score = MEAN_WEIGHT * meanDelta + PROFILE_WEIGHT * profileDelta;
    if (best === null || score < best.score) {
      best = {
        emoji: candidate.emoji,
        codepoints: candidate.codepoints,
        name: candidate.name,
        group: candidate.group,
        source: candidate.source,
        file: candidate.file,
        score,
        meanDelta,
        profileDelta,
        coverage: candidate.coverage,
      };
    }
  }
  if (best === null) throw new Error('Atlas has no RGI candidates');
  return best;
}

export function formatGrid(emojis) {
  if (emojis.length !== CELL_COUNT) {
    throw new Error(`Expected ${CELL_COUNT} emojis, got ${emojis.length}`);
  }
  const lines = [];
  for (let row = 0; row < GRID_SIZE; row += 1) {
    lines.push(emojis.slice(row * GRID_SIZE, (row + 1) * GRID_SIZE).join(''));
  }
  return lines.join('\n');
}

export function matchGrid(cells, prepared) {
  if (cells.length !== CELL_COUNT) {
    throw new Error(`Expected ${CELL_COUNT} cells, got ${cells.length}`);
  }
  const results = cells.map((rgb) => matchCell(rgb, prepared));
  const emojis = results.map((result) => result.emoji);
  return { results, emojis, text: formatGrid(emojis) };
}
