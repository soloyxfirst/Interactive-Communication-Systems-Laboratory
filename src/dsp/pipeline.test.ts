import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatFrequency,
  fromHz,
  pickBestUnit,
  resolveEquivalentCarrierModel,
  toHz,
} from '../utils/frequencyUnits';
import {
  computeTheoreticalBer,
  processAudioThroughLink,
  runConversionPipeline,
  simulateVideoFrameTransmission,
} from './pipeline';
import { DEFAULT_PARAMS, runSystemSimulation } from './simulator';

test('frequencyUnits converts accurately across Hz, kHz, MHz, and GHz', () => {
  assert.equal(toHz(2.4, 'GHz'), 2.4e9);
  assert.equal(toHz(100, 'MHz'), 1e8);
  assert.equal(toHz(48, 'kHz'), 48000);
  assert.equal(fromHz(2.4e9, 'GHz'), 2.4);
  assert.equal(fromHz(48000, 'kHz'), 48);
  assert.equal(pickBestUnit(500), 'Hz');
  assert.equal(pickBestUnit(44100), 'kHz');
  assert.equal(pickBestUnit(100e6), 'MHz');
  assert.equal(pickBestUnit(2.4e9), 'GHz');
  assert.equal(formatFrequency(2.4e9), '2.4 GHz');
});

test('resolveEquivalentCarrierModel handles 2.4 GHz and 5.8 GHz safely below Nyquist', () => {
  const direct = resolveEquivalentCarrierModel(250, 20, 4096);
  assert.equal(direct.usesEquivalentModel, false);
  assert.equal(direct.effectiveSimCarrierHz, 250);

  const wifi24 = resolveEquivalentCarrierModel(2.4e9, 20, 4096);
  assert.equal(wifi24.usesEquivalentModel, true);
  assert.ok(wifi24.effectiveSimCarrierHz > 80);
  assert.ok(wifi24.effectiveSimCarrierHz < 4096 * 0.5);
  assert.ok(Math.abs(wifi24.wavelengthM - 0.125) < 0.005);

  const wifi58 = resolveEquivalentCarrierModel(5.8e9, 20, 4096);
  assert.equal(wifi58.usesEquivalentModel, true);
  assert.ok(wifi58.effectiveSimCarrierHz >= wifi24.effectiveSimCarrierHz);
  assert.ok(wifi58.wavelengthM < wifi24.wavelengthM);
});

test('computeTheoreticalBer decreases strictly as SNR increases', () => {
  for (const mod of ['ASK', 'FSK', 'BPSK', 'DPSK', 'QPSK', 'QAM']) {
    const low = computeTheoreticalBer(mod, 2);
    const high = computeTheoreticalBer(mod, 14);
    assert.ok(low > high, `${mod}: expected BER at 2 dB (${low}) > BER at 14 dB (${high})`);
    assert.ok(high >= 0 && low <= 0.5);
  }
});

test('runConversionPipeline performs sampling, quantization, PCM encoding, and improves with bits', () => {
  const baseSim = runSystemSimulation(DEFAULT_PARAMS);
  const res3 = runConversionPipeline(baseSim.signals.m_raw, {
    samplingEnabled: true,
    samplingMode: 'sample-hold',
    samplingFreqHz: 256,
    quantizationEnabled: true,
    quantizerBits: 3,
    quantizerMode: 'uniform',
    pcmEncodingEnabled: true,
    channelSnrDb: 30,
    noiseEnabled: false,
    modulationType: 'BPSK',
    noiseSeed: 42,
  });
  const res6 = runConversionPipeline(baseSim.signals.m_raw, {
    samplingEnabled: true,
    samplingMode: 'sample-hold',
    samplingFreqHz: 256,
    quantizationEnabled: true,
    quantizerBits: 6,
    quantizerMode: 'uniform',
    pcmEncodingEnabled: true,
    channelSnrDb: 30,
    noiseEnabled: false,
    modulationType: 'BPSK',
    noiseSeed: 42,
  });

  assert.ok(res3.samplerResult && res3.samplerResult.sampledInstants.length > 0);
  assert.ok(res3.quantizerResult && res3.quantizerResult.levels === 8);
  assert.ok(res6.quantizerResult && res6.quantizerResult.levels === 64);
  assert.ok(res3.pcmResult && res3.pcmResult.bits.length > 0);
  assert.ok(res6.pcmResult!.bits.length > res3.pcmResult!.bits.length);
  assert.ok(
    res6.quantizerResult!.sqnrDb > res3.quantizerResult!.sqnrDb,
    '6-bit quantizer must achieve higher SQNR than 3-bit quantizer'
  );
  assert.equal(res3.bitErrors, 0);
});

test('processAudioThroughLink preserves length and bounds samples within [-1, 1]', () => {
  const N = 4096;
  const raw = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    raw[i] = 0.8 * Math.sin((2 * Math.PI * 440 * i) / 48000);
  }
  const processed = processAudioThroughLink(raw, 48000, {
    targetSampleRateHz: 16000,
    quantizerBits: 4,
    quantizationEnabled: true,
    samplingEnabled: true,
    snrDb: 18,
    noiseEnabled: true,
    modulationType: 'QPSK',
    seed: 101,
  });
  assert.equal(processed.length, N);
  for (let i = 0; i < N; i++) {
    assert.ok(Number.isFinite(processed[i]) && processed[i] >= -1 && processed[i] <= 1);
  }
});

test('simulateVideoFrameTransmission improves PSNR at higher SNR', () => {
  const pixels = new Float64Array(64 * 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      pixels[y * 64 + x] = (x + y) / 126;
    }
  }
  const noisy = simulateVideoFrameTransmission(pixels, 5, true, 6, 77);
  const clean = simulateVideoFrameTransmission(pixels, 35, true, 6, 77);
  assert.ok(clean.psnrDb > noisy.psnrDb);
  assert.ok(clean.mse < noisy.mse);
});

test('runSystemSimulation supports DPSK, 2.4 GHz equivalent carrier, and customDigitalBits', () => {
  const sim = runSystemSimulation({
    ...DEFAULT_PARAMS,
    inputMode: 'digital',
    txCategory: 'digital',
    modulationType: 'DPSK',
    modulatorArch: 'digital-dpsk',
    demodulatorArch: 'digital-dpsk-demod',
    actualCarrierFreqHz: 2.4e9,
    rfCarrierFreqMHz: 2400,
    customDigitalBits: [1, 0, 1, 1, 0, 0, 1, 0],
  });

  assert.ok(sim.signals.s_mod.samples.length === DEFAULT_PARAMS.sampleCount);
  assert.ok(sim.signals.s_tx.samples.length === DEFAULT_PARAMS.sampleCount);
  assert.ok(sim.signals.m_recovered.samples.length === DEFAULT_PARAMS.sampleCount);
  assert.ok(Number.isFinite(sim.metrics.linkBudget.fsplDb));
  assert.ok(
    sim.metrics.linkBudget.fsplDb > 100,
    `Expected realistic 2.4 GHz FSPL > 100 dB, got ${sim.metrics.linkBudget.fsplDb}`
  );
  for (let i = 0; i < sim.signals.s_tx.samples.length; i++) {
    assert.ok(Number.isFinite(sim.signals.s_tx.samples[i]));
  }
});

test('Ideal Channel bypasses noise, attenuation, multipath, and BW limit identically in DSP engine', () => {
  const noisy = runSystemSimulation({
    ...DEFAULT_PARAMS,
    idealChannelEnabled: false,
    noiseEnabled: true,
    snrDb: 4,
    multipathEnabled: true,
    channelBandwidthHz: 180,
  });
  const ideal = runSystemSimulation({
    ...DEFAULT_PARAMS,
    idealChannelEnabled: true,
    noiseEnabled: true,
    snrDb: 4,
    multipathEnabled: true,
    channelBandwidthHz: 180,
  });

  const tx = ideal.signals.s_tx.samples;
  const rx = ideal.signals.r_received.samples;
  const noiseSig = ideal.signals.n_channel.samples;
  assert.equal(tx.length, rx.length);
  for (let i = 0; i < tx.length; i++) {
    assert.equal(rx[i], tx[i], `Sample ${i} must match identically in ideal channel mode`);
    assert.equal(noiseSig[i], 0, `Noise sample ${i} must be 0 in ideal channel mode`);
  }
  assert.ok(
    noisy.metrics.preDetectionSnrDb < ideal.metrics.preDetectionSnrDb,
    'Ideal channel pre-detection SNR should strictly exceed noisy channel'
  );
  assert.ok(
    ideal.metrics.reconstructionCorrelation >= noisy.metrics.reconstructionCorrelation,
    'Ideal channel should maintain at least as high reconstruction correlation as noisy channel'
  );
});

test('processAudioThroughLink and simulateVideoFrameTransmission honor idealChannelEnabled and all 4 video impairment modes', () => {
  const raw = new Float32Array(1024);
  for (let i = 0; i < raw.length; i++) raw[i] = 0.7 * Math.sin((2 * Math.PI * 440 * i) / 48000);
  const idealAudio = processAudioThroughLink(raw, 48000, {
    targetSampleRateHz: 16000,
    quantizerBits: 4,
    quantizationEnabled: true,
    samplingEnabled: true,
    snrDb: 2,
    noiseEnabled: true,
    idealChannelEnabled: true,
    modulationType: 'BPSK',
    seed: 12,
  });
  assert.deepEqual(idealAudio, raw);

  const pixels = new Float64Array(48 * 32);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i % 48) / 47;

  const idealVid = simulateVideoFrameTransmission(pixels, 2, true, 6, 77, {
    idealChannelEnabled: true,
    impairmentMode: 'pixel-noise',
    width: 48,
    height: 32,
  });
  assert.equal(idealVid.mse, 0);
  assert.equal(idealVid.psnrDb, 99);
  assert.deepEqual(idealVid.received, pixels);

  for (const mode of ['pixel-noise', 'bit-errors', 'packet-loss', 'frame-degradation'] as const) {
    const impaired = simulateVideoFrameTransmission(pixels, 4, true, 6, 77, {
      idealChannelEnabled: false,
      impairmentMode: mode,
      width: 48,
      height: 32,
    });
    assert.equal(impaired.mode, mode);
    assert.ok(impaired.mse > 0, `Expected MSE > 0 for video impairment mode "${mode}"`);
    assert.equal(impaired.received.length, pixels.length);
  }
});

