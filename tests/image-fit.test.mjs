import assert from 'node:assert/strict';
import test from 'node:test';
import { computeDrawPlan } from '../src/image-fit.mjs';

test('cover crops the long side and fills the square', () => {
  assert.deepEqual(computeDrawPlan(800, 400, 512, 'cover'), {
    sx: 200,
    sy: 0,
    sw: 400,
    sh: 400,
    dx: 0,
    dy: 0,
    dw: 512,
    dh: 512,
  });
  assert.deepEqual(computeDrawPlan(400, 800, 512, 'cover'), {
    sx: 0,
    sy: 200,
    sw: 400,
    sh: 400,
    dx: 0,
    dy: 0,
    dw: 512,
    dh: 512,
  });
});

test('contain fits the short side and centers the image', () => {
  assert.deepEqual(computeDrawPlan(800, 400, 512, 'contain'), {
    sx: 0,
    sy: 0,
    sw: 800,
    sh: 400,
    dx: 0,
    dy: 128,
    dw: 512,
    dh: 256,
  });
  assert.deepEqual(computeDrawPlan(400, 800, 512, 'contain'), {
    sx: 0,
    sy: 0,
    sw: 400,
    sh: 800,
    dx: 128,
    dy: 0,
    dw: 256,
    dh: 512,
  });
});

test('stretch and square inputs use the full square', () => {
  assert.deepEqual(computeDrawPlan(800, 400, 512, 'stretch'), {
    sx: 0,
    sy: 0,
    sw: 800,
    sh: 400,
    dx: 0,
    dy: 0,
    dw: 512,
    dh: 512,
  });
  assert.deepEqual(computeDrawPlan(300, 300, 256, 'cover'), {
    sx: 0,
    sy: 0,
    sw: 300,
    sh: 300,
    dx: 0,
    dy: 0,
    dw: 256,
    dh: 256,
  });
});

test('invalid inputs are rejected', () => {
  assert.throws(() => computeDrawPlan(0, 100, 512, 'cover'), /width and height/);
  assert.throws(() => computeDrawPlan(100, 100, 0, 'cover'), /size/);
  assert.throws(() => computeDrawPlan(100, 100, 512, 'nope'), /mode/);
});
