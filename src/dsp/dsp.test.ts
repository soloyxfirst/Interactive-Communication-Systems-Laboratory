import test from 'node:test';
import assert from 'node:assert/strict';
import { besselJ } from './bessel';
import { computeLinkBudget } from './channel';
import { computeSTFT, computeSpectrum } from './fft';
import { analyzePhasors } from './phasor';
import { DEFAULT_PARAMS, runSystemSimulation } from './simulator';

test('FFT detects exact sinusoidal frequency peak and amplitude', () => {
  const sim = runSystemSimulation({
    ...DEFAULT_PARAMS,
    waveform: 'sine',
    messageAmplitude: 1.5,
    messageFrequency: 20,
    fs: 4096,
    sampleCount: 2048,
  });

  const spec = computeSpectrum(sim.signals.m_raw, 2048, 'hann');
  assert.ok(Math.abs(spec.peakFreqHz - 20) <= 2, `Expected ~20 Hz, got ${spec.peakFreqHz}`);
  assert.ok(Math.abs(spec.peakMagnitude - 1.5) < 0.08, `Expected ~1.5 V, got ${spec.peakMagnitude}`);
});

test('AM produces carrier fc and upper/lower sidebands fc ± fm and detects overmodulation', () => {
  const sim = runSystemSimulation({
    ...DEFAULT_PARAMS,
    modulationType: 'AM',
    amModIndex: 0.8,
    carrierAmplitude: 2.0,
    carrierFrequency: 250,
    messageFrequency: 20,
    noiseEnabled: false,
  });

  const spec = computeSpectrum(sim.signals.s_mod, 2048, 'hann');
  const binWidth = sim.signals.s_mod.fs / 2048;
  const binAt = (f: number) => spec.magnitudesLinear[Math.round(f / binWidth)];

  // Carrier = Ac = 2.0 V, each sideband = mu * Ac / 2 = 0.8 V
  assert.ok(Math.abs(binAt(250) - 2.0) < 0.12, `Carrier expected ~2.0, got ${binAt(250)}`);
  assert.ok(Math.abs(binAt(230) - 0.8) < 0.1, `LSB expected ~0.8, got ${binAt(230)}`);
  assert.ok(Math.abs(binAt(270) - 0.8) < 0.1, `USB expected ~0.8, got ${binAt(270)}`);
  assert.equal(sim.metrics.isOvermodulated, false);

  const overMod = runSystemSimulation({
    ...DEFAULT_PARAMS,
    modulationType: 'AM',
    amModIndex: 1.4,
  });
  assert.equal(overMod.metrics.isOvermodulated, true);
});

test('DSB-SC suppresses the carrier component completely', () => {
  const sim = runSystemSimulation({
    ...DEFAULT_PARAMS,
    modulationType: 'DSB-SC',
    modulatorArch: 'dsb-balanced',
    carrierAmplitude: 2.0,
    carrierFrequency: 250,
    messageFrequency: 20,
  });

  const spec = computeSpectrum(sim.signals.s_mod, 2048, 'hann');
  const binWidth = sim.signals.s_mod.fs / 2048;
  const binAt = (f: number) => spec.magnitudesLinear[Math.round(f / binWidth)];

  assert.ok(binAt(250) < 0.05, `Carrier should be suppressed, got ${binAt(250)}`);
  assert.ok(binAt(230) > 0.85, `LSB should be ~1.0, got ${binAt(230)}`);
  assert.ok(binAt(270) > 0.85, `USB should be ~1.0, got ${binAt(270)}`);
});

test('FM Bessel spectrum and Carson bandwidth match theoretical formulas', () => {
  // J0(2.4048) is famously near 0 (carrier null!)
  assert.ok(Math.abs(besselJ(0, 2.4048)) < 0.01);
  assert.ok(Math.abs(besselJ(0, 0) - 1) < 1e-9);

  const sim = runSystemSimulation({
    ...DEFAULT_PARAMS,
    modulationType: 'FM',
    fmFreqDeviation: 60,
    messageFrequency: 20,
    carrierFrequency: 300,
    demodulatorArch: 'fm-pll',
  });

  assert.equal(sim.metrics.fmBeta, 3);
  assert.equal(sim.metrics.carsonBandwidthHz, 160);
  assert.ok(
    sim.metrics.reconstructionCorrelation > 0.85,
    `Expected strong FM PLL recovery correlation, got ${sim.metrics.reconstructionCorrelation}`
  );
});

test('AM Envelope Detector and DSB-SC Costas Loop recover original message accurately', () => {
  const amRec = runSystemSimulation({
    ...DEFAULT_PARAMS,
    modulationType: 'AM',
    demodulatorArch: 'am-envelope',
    amModIndex: 0.7,
    snrDb: 30,
  });
  assert.ok(
    amRec.metrics.reconstructionCorrelation > 0.92,
    `AM envelope correlation too low: ${amRec.metrics.reconstructionCorrelation}`
  );

  const costasRec = runSystemSimulation({
    ...DEFAULT_PARAMS,
    modulationType: 'DSB-SC',
    modulatorArch: 'dsb-balanced',
    demodulatorArch: 'dsb-costas',
    loPhaseErrorDeg: 15,
    snrDb: 30,
  });
  assert.ok(
    costasRec.metrics.reconstructionCorrelation > 0.85,
    `Costas loop correlation too low: ${costasRec.metrics.reconstructionCorrelation}`
  );
});

test('Friis FSPL and Link Budget match Rural 5 GHz Wireless Link worked example from dossier', () => {
  // Example A from Communication_Channel_Mechanics_and_Path_Loss_4e7f3806.pdf:
  // f = 5 GHz (5000 MHz), R = 500 m (0.5 km), Pt = 2 dBm, Gt = Gr = 25 dBi, Pr = -48.4 dBm
  const budget = computeLinkBudget(
    {
      ...DEFAULT_PARAMS,
      channelMedium: 'wireless-fspl',
      rfCarrierFreqMHz: 5000,
      distanceKm: 0.5,
      txPowerDbm: 2,
      txAntennaGainDbi: 25,
      rxAntennaGainDbi: 25,
      rxSensitivityDbm: -85,
      cableLengthM: 0,
      atmosphericLossDb: 0,
    },
    10000
  );

  assert.ok(Math.abs(budget.fsplDb - 100.4) < 0.15, `Expected ~100.4 dB, got ${budget.fsplDb}`);
  assert.ok(Math.abs(budget.receivedPowerDbm - -48.4) < 0.15, `Expected ~-48.4 dBm, got ${budget.receivedPowerDbm}`);
  assert.ok(Math.abs(budget.linkMarginDb - 36.6) < 0.15, `Expected ~36.6 dB, got ${budget.linkMarginDb}`);
  assert.equal(budget.isFeasible, true);
});

test('STFT waterfall and Phasor applicability analysis handle sinusoidal vs noise signals properly', () => {
  const sim = runSystemSimulation({
    ...DEFAULT_PARAMS,
    waveform: 'sine',
    noiseEnabled: true,
    snrDb: 20,
  });

  const stft = computeSTFT(sim.signals.s_mod, { windowSize: 256, overlapRatio: 0.75, fftSize: 256 });
  assert.ok(stft.numTimeFrames > 10);
  assert.ok(stft.numFreqBins === 129);

  const sinePhasor = analyzePhasors(sim.signals.m_raw);
  assert.equal(sinePhasor.applicability, 'single-tone');

  const noisePhasor = analyzePhasors(sim.signals.n_channel);
  assert.equal(noisePhasor.applicability, 'broadband-non-sinusoidal');
});

const peakOf = (arr: Float64Array) => {
  let m = 0;
  for (let i = 0; i < arr.length; i++) {
    const a = Math.abs(arr[i]);
    if (a > m) m = a;
  }
  return m;
};

const rmsOf = (arr: Float64Array) => {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i] * arr[i];
  return Math.sqrt(s / Math.max(1, arr.length));
};

test('3-tone multitone sums three independent tones and propagates amplitude changes to FFT & modulated signal', () => {
  const baseSim = runSystemSimulation({
    ...DEFAULT_PARAMS,
    waveform: 'multitone',
    noiseEnabled: false,
    multitoneTones: [
      { amplitude: 1.0, frequency: 12, phaseDeg: 0 },
      { amplitude: 0.6, frequency: 28, phaseDeg: 45 },
      { amplitude: 0.4, frequency: 48, phaseDeg: 90 },
    ],
  });

  const specBase = computeSpectrum(baseSim.signals.m_raw, 2048, 'hann');
  const bw = baseSim.signals.m_raw.fs / 2048;
  const peakNear = (spec: ReturnType<typeof computeSpectrum>, freq: number) => {
    const center = Math.round(freq / bw);
    return Math.max(
      spec.magnitudesLinear[Math.max(0, center - 1)],
      spec.magnitudesLinear[center],
      spec.magnitudesLinear[center + 1]
    );
  };

  assert.ok(Math.abs(peakNear(specBase, 12) - 1.0) < 0.15, `Expected Tone 1 ~1.0V, got ${peakNear(specBase, 12)}`);
  assert.ok(Math.abs(peakNear(specBase, 28) - 0.6) < 0.15, `Expected Tone 2 ~0.6V, got ${peakNear(specBase, 28)}`);
  assert.ok(Math.abs(peakNear(specBase, 48) - 0.4) < 0.15, `Expected Tone 3 ~0.4V, got ${peakNear(specBase, 48)}`);

  // Boost Tone 1 independently and verify Tone 1 peak rises while Tone 2 stays ~0.6V
  const boostedTone1 = runSystemSimulation({
    ...DEFAULT_PARAMS,
    waveform: 'multitone',
    noiseEnabled: false,
    multitoneTones: [
      { amplitude: 2.2, frequency: 12, phaseDeg: 0 },
      { amplitude: 0.6, frequency: 28, phaseDeg: 45 },
      { amplitude: 0.4, frequency: 48, phaseDeg: 90 },
    ],
  });
  const specBoost = computeSpectrum(boostedTone1.signals.m_raw, 2048, 'hann');
  assert.ok(peakNear(specBoost, 12) > 1.9, `Expected boosted Tone 1 > 1.9V, got ${peakNear(specBoost, 12)}`);
  assert.ok(Math.abs(peakNear(specBoost, 28) - 0.6) < 0.15, `Tone 2 should remain ~0.6V`);
  assert.ok(rmsOf(boostedTone1.signals.s_mod.samples) > rmsOf(baseSim.signals.s_mod.samples), 'Modulated RMS should reflect increased message amplitude');
});

test('Message amplitude, carrier amplitude, and PA gain propagate to output signals; DSB-LC, BPSK, and QPSK run cleanly', () => {
  const lowAmp = runSystemSimulation({
    ...DEFAULT_PARAMS,
    modulationType: 'DSB-SC',
    messageAmplitude: 0.8,
    carrierAmplitude: 1.0,
    powerAmpGainDb: 0,
  });
  const highAmp = runSystemSimulation({
    ...DEFAULT_PARAMS,
    modulationType: 'DSB-SC',
    messageAmplitude: 2.4,
    carrierAmplitude: 2.0,
    powerAmpGainDb: 12,
  });
  assert.ok(peakOf(highAmp.signals.m_raw.samples) > peakOf(lowAmp.signals.m_raw.samples) * 2.5);
  assert.ok(rmsOf(highAmp.signals.s_mod.samples) > rmsOf(lowAmp.signals.s_mod.samples) * 4.0);
  assert.ok(rmsOf(highAmp.signals.s_tx.samples) > rmsOf(lowAmp.signals.s_tx.samples) * 8.0);

  for (const mod of ['DSB-LC', 'BPSK', 'QPSK'] as const) {
    const res = runSystemSimulation({
      ...DEFAULT_PARAMS,
      modulationType: mod,
      matchTxModulation: true,
    });
    assert.ok(res.signals.s_mod.samples.length === DEFAULT_PARAMS.sampleCount);
    assert.ok(rmsOf(res.signals.s_mod.samples) > 0.1);
  }
});

