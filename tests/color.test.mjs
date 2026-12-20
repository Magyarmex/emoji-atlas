import assert from 'node:assert/strict';
import test from 'node:test';
import { deltaE00, srgbToLab } from '../src/color.mjs';

function close(actual, expected, tolerance = 0.001) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected} ± ${tolerance}, got ${actual}`,
  );
}

function closeLab(actual, expected, tolerance = 0.01) {
  for (let i = 0; i < 3; i += 1) close(actual[i], expected[i], tolerance);
}

test('sRGB black, white, and primaries convert to CIELAB D65', () => {
  closeLab(srgbToLab([0, 0, 0]), [0, 0, 0]);
  closeLab(srgbToLab([255, 255, 255]), [100, 0, 0]);
  closeLab(srgbToLab([255, 0, 0]), [53.2408, 80.0925, 67.2032], 0.02);
  closeLab(srgbToLab([0, 255, 0]), [87.7347, -86.1827, 83.1793], 0.02);
  closeLab(srgbToLab([0, 0, 255]), [32.297, 79.1875, -107.8602], 0.02);
});

test('mid gray is neutral', () => {
  const [L, a, b] = srgbToLab([128, 128, 128]);
  close(L, 53.585, 0.02);
  close(a, 0, 0.01);
  close(b, 0, 0.01);
});

test('CIEDE2000 matches published reference pairs', () => {
  const pairs = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
    [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
    [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
    [[50, -1.1848, -84.8006], [50, 0, -82.7485], 1.0],
    [[50, -0.9009, -85.5211], [50, 0, -82.7485], 1.0],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, -1, 2], [50, 0, 0], 2.3669],
  ];
  for (const [left, right, expected] of pairs) {
    close(deltaE00(left, right), expected, 0.001);
  }
});

test('CIEDE2000 is symmetric and zero for identical colors', () => {
  const a = [53.24, 80.09, 67.2];
  const b = [32.3, 79.19, -107.86];
  close(deltaE00(a, b), deltaE00(b, a), 1e-10);
  close(deltaE00(a, a), 0, 1e-12);
});
