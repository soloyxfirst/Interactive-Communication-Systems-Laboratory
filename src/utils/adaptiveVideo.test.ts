import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeAdaptiveSpatialFft2D,
  computeAdaptiveVideoResolution,
} from './spatialFft';

test('computeAdaptiveVideoResolution preserves portrait 512x1000 in High Quality mode without upscaling', () => {
  const res = computeAdaptiveVideoResolution(512, 1000, 'high');
  assert.equal(res.procWidth, 512);
  assert.equal(res.procHeight, 1000);
  assert.ok(res.procWidth <= 1040 && res.procHeight <= 1040);
  assert.equal(res.fftWidth, 256);
  assert.equal(res.fftHeight, 256);
});

test('computeAdaptiveVideoResolution never upscales smaller originals (320x240)', () => {
  for (const mode of ['high', 'balanced', 'performance'] as const) {
    const res = computeAdaptiveVideoResolution(320, 240, mode);
    if (mode === 'high' || mode === 'balanced') {
      assert.equal(res.procWidth, 320);
      assert.equal(res.procHeight, 240);
    } else {
      assert.ok(res.procWidth <= 260 && res.procHeight <= 260);
      assert.ok(Math.abs(res.procWidth / res.procHeight - 320 / 240) < 0.05);
    }
  }
});

test('computeAdaptiveVideoResolution scales 1920x1080 proportionally within 1040x1040 boundary', () => {
  const res = computeAdaptiveVideoResolution(1920, 1080, 'high');
  assert.ok(res.procWidth <= 1040 && res.procHeight <= 1040);
  assert.equal(res.procWidth, 1040);
  assert.equal(res.procHeight, 585);
  assert.ok(Math.abs(res.procWidth / res.procHeight - 16 / 9) < 0.02);
});

test('computeAdaptiveSpatialFft2D produces rectangular zero-padded power-of-2 grid normalized to [0, 1]', () => {
  const w = 60;
  const h = 110;
  const pixels = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      pixels[y * w + x] = 0.5 + 0.4 * Math.sin((2 * Math.PI * 3 * x) / w);
    }
  }
  const fft = computeAdaptiveSpatialFft2D(pixels, w, h, 'balanced');
  assert.equal(fft.width, 64);
  assert.equal(fft.height, 128);
  assert.equal(fft.magnitudeNorm.length, 64 * 128);
  for (let i = 0; i < fft.magnitudeNorm.length; i++) {
    assert.ok(
      Number.isFinite(fft.magnitudeNorm[i]) &&
        fft.magnitudeNorm[i] >= 0 &&
        fft.magnitudeNorm[i] <= 1
    );
  }
  assert.ok(fft.dcEnergyRatio > 0 && fft.dcEnergyRatio <= 1);
});
