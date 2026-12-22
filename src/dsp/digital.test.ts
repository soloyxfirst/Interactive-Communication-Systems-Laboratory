import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySampler,
  applyReconstructionFilter,
  applyQuantizer,
  pcmEncode,
  pcmDecode,
  lineEncode,
  lineDecode,
  simulateDigitalLink,
  modulateFsk,
  demodulateFsk,
  parseBitSequence,
  type LineCodeScheme,
  type DigitalModScheme,
} from './digital.ts';
import { computeSpatialFft2D } from '../utils/spatialFft.ts';
import { generateMessageSignal } from './signals.ts';
import { DEFAULT_PARAMS } from './simulator.ts';

test('applySampler produces correct ideal/natural/flat-top/sample-hold signals and Nyquist check', () => {
  const fs = 1000;
  const N = 500;
  const time = new Float64Array(N);
  const input = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    time[i] = i / fs;
    input[i] = Math.sin(2 * Math.PI * 10 * time[i]); // 10 Hz sine
  }

  const okSampled = applySampler(input, time, fs, { mode: 'ideal', sampleRateHz: 100 });
  assert.equal(okSampled.isAliased, false);
  assert.ok(okSampled.sampledInstants.length >= 45 && okSampled.sampledInstants.length <= 55);
  assert.equal(okSampled.samples[okSampled.sampledInstants[5]], input[okSampled.sampledInstants[5]]);

  const aliased = applySampler(input, time, fs, { mode: 'sample-hold', sampleRateHz: 15 });
  assert.equal(aliased.isAliased, true);

  const flatTop = applySampler(input, time, fs, { mode: 'flat-top', sampleRateHz: 50, dutyCycle: 0.3 });
  assert.ok(flatTop.sampledInstants.length >= 20);
  const firstIdx = flatTop.sampledInstants[1];
  assert.equal(flatTop.samples[firstIdx], flatTop.samples[firstIdx + 1]);

  const recon = applyReconstructionFilter(okSampled.samples, fs, 40);
  assert.equal(recon.length, N);
  assert.ok(Number.isFinite(recon[N >> 1]));
});

test('applyQuantizer respects L = 2^n levels, step size, SQNR growth, and mid-tread zero', () => {
  const N = 512;
  const input = new Float64Array(N);
  for (let i = 0; i < N; i++) input[i] = Math.sin((2 * Math.PI * 4 * i) / N);

  const q2 = applyQuantizer(input, { mode: 'uniform', bits: 2, minAmp: -1, maxAmp: 1 });
  const q4 = applyQuantizer(input, { mode: 'uniform', bits: 4, minAmp: -1, maxAmp: 1 });
  const qMu = applyQuantizer(input, { mode: 'non-uniform', bits: 4, minAmp: -1, maxAmp: 1, mu: 255 });
  const qTread = applyQuantizer(new Float64Array([0, 0.01, -0.01]), {
    mode: 'mid-tread',
    bits: 4,
    minAmp: -1,
    maxAmp: 1,
  });

  assert.equal(q2.levels, 4);
  assert.equal(q4.levels, 16);
  assert.ok(Math.abs(q4.stepSize - 2 / 16) < 1e-9);
  assert.ok(q4.sqnrDb > q2.sqnrDb + 8, `Expected 4-bit SQNR (${q4.sqnrDb}) > 2-bit (${q2.sqnrDb}) + 8dB`);
  assert.equal(qMu.levels, 16);
  assert.ok(Number.isFinite(qMu.sqnrDb));
  assert.equal(qTread.quantized[0], 0);
});

test('PCM encode/decode roundtrip preserves stepped range', () => {
  const N = 128;
  const input = new Float64Array(N);
  for (let i = 0; i < N; i++) input[i] = Math.cos((2 * Math.PI * 2 * i) / N);
  const q = applyQuantizer(input, { mode: 'uniform', bits: 4, minAmp: -1, maxAmp: 1 });
  const enc = pcmEncode(q.indices, 4, N, 1000, 8);
  assert.equal(enc.bits.length, Math.ceil(N / 8) * 4);
  const dec = pcmDecode(enc.bits, 4, -1, 1, N);
  assert.equal(dec.length, N);
  assert.ok(Math.abs(dec[0] - input[0]) < 0.25);
});

test('All 7 line codes roundtrip cleanly', () => {
  const bits = parseBitSequence('1011001010');
  const schemes: LineCodeScheme[] = [
    'NRZ-L',
    'NRZ-I',
    'Unipolar NRZ',
    'Polar NRZ',
    'RZ',
    'Manchester',
    'Differential Manchester',
  ];
  for (const scheme of schemes) {
    const enc = lineEncode(bits, scheme, bits.length * 40, 1);
    const dec = lineDecode(enc.waveform, scheme, bits.length);
    assert.deepEqual(dec, bits, `Line code roundtrip failed for ${scheme}`);
  }
});

test('Digital mod/demod (ASK, FSK, BPSK, DPSK, QPSK, QAM) achieve 0 BER cleanly at high SNR and higher BER with heavy noise', () => {
  const bits = parseBitSequence('1010110011010010');
  const schemes: DigitalModScheme[] = ['ASK', 'FSK', 'BPSK', 'DPSK', 'QPSK', 'QAM'];
  for (const scheme of schemes) {
    const clean = simulateDigitalLink({
      scheme,
      bits,
      fs: 4000,
      sampleCount: 1600,
      carrierAmplitude: 2,
      carrierFrequency: 200,
      fskSpaceFreq: 120,
      fskMarkFreq: 280,
      qamOrder: 16,
      noiseEnabled: false,
    });
    assert.equal(clean.ber, 0, `Expected BER=0 cleanly for ${scheme}, got ${clean.ber} (tx=${clean.bits.join('')}, rx=${clean.recoveredBits.join('')})`);
    assert.ok(clean.constellation.length > 0);
    assert.ok(clean.eyeTraces.length > 0);
  }

  const noisy = simulateDigitalLink({
    scheme: 'QAM',
    bits: parseBitSequence('10101100110100101111000010101101'),
    fs: 4000,
    sampleCount: 1600,
    carrierAmplitude: 2,
    carrierFrequency: 200,
    qamOrder: 64,
    snrDb: -2,
    noiseEnabled: true,
    noiseSeed: 99,
  });
  assert.ok(noisy.ber > 0, 'Expected noisy 64-QAM link to produce nonzero BER');
});

test('computeSpatialFft2D computes centered log magnitude spectrum from image luminance', () => {
  const N = 32;
  const img = new Float64Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // Horizontal spatial sinusoid
      img[y * N + x] = 0.5 + 0.5 * Math.cos((2 * Math.PI * 4 * x) / N);
    }
  }
  const fft = computeSpatialFft2D(img, N);
  assert.equal(fft.size, N);
  assert.equal(fft.magnitudeNorm.length, N * N);
  assert.ok(fft.dcEnergyRatio > 0 && fft.dcEnergyRatio <= 1);
  // Peak off-DC bin should appear along horizontal axis y = N/2 at x = N/2 ± 4
  const center = N / 2;
  const peakHoriz = fft.rawMagnitude[center * N + (center + 4)];
  const offAxis = fft.rawMagnitude[(center + 4) * N + center];
  assert.ok(peakHoriz > offAxis * 3, 'Expected horizontal wave to dominate horizontal spatial frequency axis');
});

test('Independent modulateFsk and demodulateFsk process received r(t) strictly without referenceBits', () => {
  const bits = parseBitSequence('101100101010');
  const fs = 10000;
  const sampleCount = 2400;

  const mod = modulateFsk({
    bits,
    fs,
    sampleCount,
    carrierAmplitude: 3,
    carrierFrequency: 1000,
    fskSpaceFreq: 500,
    fskMarkFreq: 1500,
  });

  // Coherent recovery without providing referenceBits at all
  const coh = demodulateFsk(mod.modulated, {
    fs,
    numBits: bits.length,
    carrierFrequency: 1000,
    fskSpaceFreq: 500,
    fskMarkFreq: 1500,
    coherent: true,
  });
  assert.deepEqual(coh.recoveredBits, bits, 'Coherent FSK demod should recover exact transmitted bits blindly');

  // Non-coherent envelope recovery even with 90° LO phase offset
  const nonCoh = demodulateFsk(mod.modulated, {
    fs,
    numBits: bits.length,
    carrierFrequency: 1000,
    fskSpaceFreq: 500,
    fskMarkFreq: 1500,
    carrierPhaseDeg: 90,
    coherent: false,
  });
  assert.deepEqual(nonCoh.recoveredBits, bits, 'Non-coherent FSK demod should be phase-invariant and recover exact bits');

  // Swapping demodulator space/mark LO frequencies must invert recovered bits, proving demod truly reads r(t)
  const swapped = demodulateFsk(mod.modulated, {
    fs,
    numBits: bits.length,
    carrierFrequency: 1000,
    fskSpaceFreq: 1500,
    fskMarkFreq: 500,
    coherent: true,
  });
  const inverted = bits.map((b) => 1 - b);
  assert.deepEqual(swapped.recoveredBits, inverted, 'Swapping f_c0/f_c1 in FSK demod must invert recovered bits');
});

test('Input message amplitude scales actual waveform peak linearly (2V to 10V)', () => {
  const amps = [2, 4, 6, 8, 10];
  for (const amp of amps) {
    const sig = generateMessageSignal({
      ...DEFAULT_PARAMS,
      waveform: 'sine',
      messageAmplitude: amp,
      inputGain: 1,
      preEmphasisEnabled: false,
    });
    let maxAbs = 0;
    for (let i = 0; i < sig.samples.length; i++) {
      const a = Math.abs(sig.samples[i]);
      if (a > maxAbs) maxAbs = a;
    }
    assert.ok(Math.abs(maxAbs - amp) < 0.05, `Expected peak ~${amp} V, got ${maxAbs}`);
  }
});
