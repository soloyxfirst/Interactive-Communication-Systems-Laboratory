import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_MULTIPATH_2D_PARAMS,
  applyPropagationModelToSignal,
  buildFsplDistanceCurve,
  computeFriisPathLoss,
  computeIonosphericPropagation,
  computeMultipath2D,
  computeMultipathFading,
  computeRayleighPdf,
  computeRicianPdf,
  generateFadingEnvelope,
  computeEnvelopeFadeDepthDb,
} from './propagation';
import type { SignalData } from './types';
import { simulateLabGraph } from '../lab/engine';
import type { LabNode, LabWire } from '../lab/types';
import { PROPAGATION_EXPERIMENTS } from '../data/propagationExperiments';

function makeTestAmSignal(n = 512, fs = 4096): SignalData {
  const samples = new Float64Array(n);
  const time = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    time[i] = t;
    samples[i] = (1 + 0.7 * Math.cos(2 * Math.PI * 24 * t)) * Math.cos(2 * Math.PI * 240 * t);
  }
  return {
    samples,
    time,
    fs,
    metadata: { id: 's_tx', label: 'Test AM', equation: '', units: 'V', domainHint: 'passband' },
  };
}

test('Friis equation obeys +6.02 dB FSPL per doubling of distance and frequency', () => {
  const r1 = computeFriisPathLoss(20, 2, 2, 900e6, 1000);
  const r2 = computeFriisPathLoss(20, 2, 2, 900e6, 2000);
  const rF = computeFriisPathLoss(20, 2, 2, 1800e6, 1000);

  assert.ok(Math.abs(r2.fsplDb - r1.fsplDb - 6.0206) < 0.05, `Expected ~6.02 dB, got ${r2.fsplDb - r1.fsplDb}`);
  assert.ok(Math.abs(rF.fsplDb - r1.fsplDb - 6.0206) < 0.05, `Expected ~6.02 dB for double freq`);
  assert.ok(Math.abs(r1.receivedPowerDbm - (20 + 2 + 2 - r1.fsplDb)) < 1e-6);

  const curve = buildFsplDistanceCurve(20, 2, 2, 900e6, 100, 10000, 10);
  assert.equal(curve.length, 10);
  assert.ok(curve[0].receivedPowerDbm > curve[9].receivedPowerDbm);
});

test('Ionospheric virtual height, MUF skip zone, and D-layer 1/f^2 absorption respond truthfully', () => {
  const lowH = computeIonosphericPropagation({ virtualHeightKm: 180, rxDistanceKm: 950, carrierFreqMHz: 6.0 });
  const highH = computeIonosphericPropagation({ virtualHeightKm: 380, rxDistanceKm: 950, carrierFreqMHz: 6.0 });
  assert.ok(highH.slantDistanceKm > lowH.slantDistanceKm);
  assert.ok(highH.delayMs > lowH.delayMs);
  assert.ok(highH.incidenceAngleDeg < lowH.incidenceAngleDeg);

  // D-layer absorption decreases as frequency rises (daytime)
  const lowF = computeIonosphericPropagation({ carrierFreqMHz: 3.2, timeOfDay: 'day', condition: 'moderate' });
  const midF = computeIonosphericPropagation({ carrierFreqMHz: 7.0, timeOfDay: 'day', condition: 'moderate' });
  assert.ok(lowF.dLayerAbsorptionDb > midF.dLayerAbsorptionDb);

  // Exceeding MUF triggers penetration / skip zone loss
  const highF = computeIonosphericPropagation({ carrierFreqMHz: 26.0, timeOfDay: 'night', condition: 'disturbed' });
  assert.equal(highF.penetrates, true);
  assert.ok(highF.penetrationLossDb > 15);
  assert.ok(highF.receivedPowerDbm < midF.receivedPowerDbm);
});

test('2D Multipath adding obstacle adds ray paths and moving RX swings coherent power', () => {
  const base = computeMultipath2D({ ...DEFAULT_MULTIPATH_2D_PARAMS, obstacles: [] });
  const withObs = computeMultipath2D({ ...DEFAULT_MULTIPATH_2D_PARAMS });
  assert.ok(withObs.paths.length > base.paths.length, 'Adding obstacles must add multipath ray paths');

  // Sweep RX across 1 wavelength (~0.333 m at 900 MHz) to observe constructive vs destructive swing
  let minP = Infinity;
  let maxP = -Infinity;
  for (let i = 0; i <= 40; i++) {
    const res = computeMultipath2D({
      ...DEFAULT_MULTIPATH_2D_PARAMS,
      groundReflectionCoeff: 0.85,
      rx: { x: 490 + (i / 40) * 0.6, y: 24 },
    });
    minP = Math.min(minP, res.coherentPowerDbm);
    maxP = Math.max(maxP, res.coherentPowerDbm);
  }
  assert.ok(maxP - minP > 3.0, `Expected measurable constructive/destructive swing, got ${(maxP - minP).toFixed(2)} dB`);
});

test('Rayleigh and Rician fading PDFs and envelopes behave physically (higher K reduces fade depth)', () => {
  const rayEnv = generateFadingEnvelope(512, 1024, 'rayleigh', 0, 18, 123);
  const ricEnvHighK = generateFadingEnvelope(512, 1024, 'rician', 14, 18, 123);
  const rayDepth = computeEnvelopeFadeDepthDb(rayEnv);
  const ricDepth = computeEnvelopeFadeDepthDb(ricEnvHighK);
  assert.ok(rayDepth < ricDepth, `Expected Rayleigh (${rayDepth.toFixed(1)} dB) to fade deeper than high-K Rician (${ricDepth.toFixed(1)} dB)`);

  // PDF sanity: Rician with K=0 reduces to Rayleigh
  const r = 0.8;
  assert.ok(Math.abs(computeRayleighPdf(r, Math.SQRT1_2) - computeRicianPdf(r, 0, 1.0)) < 1e-6);

  const fadingSim = computeMultipathFading(DEFAULT_MULTIPATH_2D_PARAMS, 6, 12, 1.8, 77);
  assert.equal(fadingSim.sweep.length, 80);
  assert.ok(fadingSim.rmsDelaySpreadNs >= 0);
});

test('Propagation models and Sandbox channel blocks genuinely alter signal output vs Ideal', () => {
  const tx = makeTestAmSignal();
  const ideal = applyPropagationModelToSignal(tx, 'ideal');
  const fspl = applyPropagationModelToSignal(tx, 'fspl', { distanceKm: 5, carrierFreqMHz: 1800, noiseEnabled: false });
  const iono = applyPropagationModelToSignal(tx, 'ionospheric', { ionospheric: { carrierFreqMHz: 7.2, rxDistanceKm: 950 }, noiseEnabled: false });
  const mp = applyPropagationModelToSignal(tx, 'multipath-2d', { multipath2D: { rx: { x: 490, y: 24 } }, noiseEnabled: false });

  assert.equal(ideal.totalLossDb, 0);
  assert.deepEqual(Array.from(ideal.samples), Array.from(tx.samples));
  assert.ok(fspl.totalLossDb > 80);
  assert.ok(iono.totalLossDb > 90);
  assert.ok(mp.paths.length >= 2);

  // Verify Sandbox Lab propagation chain: Sine -> AM Mod -> 2D Multipath -> Time Output
  const nodes: LabNode[] = [
    { id: 'n1', kind: 'sine', label: 'Sine', x: 0, y: 0, width: 180, height: 100, rotation: 0, params: { amplitude: 1, frequency: 1000 } },
    { id: 'n2', kind: 'am-mod', label: 'AM', x: 200, y: 0, width: 180, height: 100, rotation: 0, params: { modIndex: 0.8, carrierFrequency: 15000 } },
    { id: 'n3', kind: 'multipath-2d-channel', label: 'MP', x: 400, y: 0, width: 180, height: 100, rotation: 0, params: { idealChannel: false, rxX: 490, carrierFreqMHz: 900, noiseEnabled: false } },
    { id: 'n4', kind: 'time-output', label: 'Out', x: 600, y: 0, width: 180, height: 100, rotation: 0, params: {} },
  ];
  const wires: LabWire[] = [
    { id: 'w1', fromNodeId: 'n1', fromPortId: 'out', toNodeId: 'n2', toPortId: 'msg' },
    { id: 'w2', fromNodeId: 'n2', fromPortId: 'out', toNodeId: 'n3', toPortId: 'in' },
    { id: 'w3', fromNodeId: 'n3', fromPortId: 'out', toNodeId: 'n4', toPortId: 'in' },
  ];
  const simRes = simulateLabGraph(nodes, wires);
  assert.ok(simRes.nodeResults['n3']?.primarySignal?.samples.length);
  assert.ok(simRes.nodeResults['n4']?.primarySignal?.samples.length);
  assert.equal(PROPAGATION_EXPERIMENTS.length, 5);
  for (const exp of PROPAGATION_EXPERIMENTS) {
    assert.equal(exp.sandboxTemplate.starterWires.length, 0, 'Starter templates must NOT reveal pre-wired solutions');
  }
});
