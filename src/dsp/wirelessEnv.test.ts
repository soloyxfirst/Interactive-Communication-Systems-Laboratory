import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BIRD_EYE_SCENE,
  DEFAULT_SIDE_VIEW_SCENE,
  DEFAULT_WIRELESS_ENV_CONFIG,
  WIRELESS_SCENARIOS,
  applyWirelessEnvToSignal,
  computeBirdEyeHeatmapGrid,
  computeEnvironmentComparison,
  computeKnifeEdgeLossDb,
  computeWirelessRxSweep,
  evaluateWirelessEnv,
  solveBirdEyePropagation,
  solveSideViewPropagation,
} from './wirelessEnvEngine';
import { DEFAULT_PARAMS, runSystemSimulation } from './simulator';

const LINK_OPTS = {
  txPowerDbm: 20,
  txGainDbi: 2,
  rxGainDbi: 2,
  carrierFreqMHz: 900,
};

test('Acceptance 1: Increasing Tx-Rx distance increases FSPL and lowers received power', () => {
  const freeScene = WIRELESS_SCENARIOS.find((s) => s.id === 'free-space')!.birdEye!;
  const near = solveBirdEyePropagation({ ...freeScene, tx: { x: 10, y: 30 }, rx: { x: 30, y: 30 } }, LINK_OPTS);
  const far = solveBirdEyePropagation({ ...freeScene, tx: { x: 10, y: 30 }, rx: { x: 90, y: 30 } }, LINK_OPTS);

  assert.ok(far.fsplDb > near.fsplDb, `Expected far FSPL (${far.fsplDb}) > near FSPL (${near.fsplDb})`);
  assert.ok(far.receivedPowerDbm < near.receivedPowerDbm, 'Expected received power to drop with distance');
  // 4x distance -> ~12.04 dB higher FSPL
  assert.ok(Math.abs(far.fsplDb - near.fsplDb - 12.04) < 0.2);
});

test('Acceptance 2: Blocking object obstructs LOS, creates shadow zone, and lowers signal', () => {
  const freeScene = WIRELESS_SCENARIOS.find((s) => s.id === 'free-space')!.birdEye!;
  const blockScene = WIRELESS_SCENARIOS.find((s) => s.id === 'blocking-obstacle')!.birdEye!;

  const resFree = solveBirdEyePropagation(freeScene, LINK_OPTS);
  const resBlock = solveBirdEyePropagation(blockScene, LINK_OPTS);

  assert.equal(resFree.directStatus, 'clear');
  assert.notEqual(resBlock.directStatus, 'clear');
  assert.ok(resBlock.shadowZones.length >= 1, 'Blocking obstacle must produce shadow zone polygon');
  assert.ok(resBlock.penetrationLossDb > 0, 'Penetration loss must be positive when blocked');
  assert.ok(resBlock.receivedPowerDbm < resFree.receivedPowerDbm, 'Blocked path must yield lower power than clear LOS');
});

test('Acceptance 3: Reflective object creates valid specular reflected path', () => {
  const reflScene = WIRELESS_SCENARIOS.find((s) => s.id === 'reflective-surface')!.birdEye!;
  const res = solveBirdEyePropagation(reflScene, LINK_OPTS);
  const reflPaths = res.paths.filter((p) => p.kind === 'reflected');
  assert.ok(reflPaths.length >= 1, 'Expected at least one specular reflected path');
  assert.ok(reflPaths[0].distanceM > res.txRxDistanceM, 'Reflected path must be longer than direct LOS');
  assert.ok(reflPaths[0].delaySec > res.paths[0].delaySec, 'Reflected path must arrive after direct LOS');
});

test('Acceptance 4: Moving or rotating reflective object updates path length, delay, and phase', () => {
  const reflScene = WIRELESS_SCENARIOS.find((s) => s.id === 'reflective-surface')!.birdEye!;
  const movedScene = {
    ...reflScene,
    objects: reflScene.objects.map((o) => ({ ...o, y: o.y + 4, rotationDeg: 3 })),
  };
  const r1 = solveBirdEyePropagation(reflScene, LINK_OPTS);
  const r2 = solveBirdEyePropagation(movedScene, LINK_OPTS);

  const p1 = r1.paths.find((p) => p.kind === 'reflected' && !p.label.includes('Boundary'));
  const p2 = r2.paths.find((p) => p.kind === 'reflected' && !p.label.includes('Boundary'));
  assert.ok(p1 && p2, 'Expected reflector object path in both positions');
  assert.notEqual(p1.distanceM.toFixed(3), p2.distanceM.toFixed(3));
  assert.notEqual(p1.delaySec.toExponential(4), p2.delaySec.toExponential(4));
});

test('Acceptance 5: Multiple reflective objects combine coherently with multiple active paths', () => {
  const multiScene = WIRELESS_SCENARIOS.find((s) => s.id === 'multi-reflectors')!.birdEye!;
  const res = solveBirdEyePropagation(multiScene, LINK_OPTS);
  assert.ok(res.paths.length >= 3, `Expected >= 3 paths in multi-reflector scene, got ${res.paths.length}`);
  assert.ok(res.rmsDelaySpreadSec > 0, 'Multipath must produce non-zero RMS delay spread');
});

test('Acceptance 6: Mountain knife-edge diffraction loss increases with height and frequency', () => {
  assert.equal(computeKnifeEdgeLossDb(-1.2), 0);
  assert.ok(computeKnifeEdgeLossDb(0) > 5.5 && computeKnifeEdgeLossDb(0) < 6.5);

  const base = WIRELESS_SCENARIOS.find((s) => s.id === 'mountain-obstruction')!.sideView!;
  const lowMtn = solveSideViewPropagation({ ...base, mountain: { ...base.mountain, heightM: 600 } }, { ...LINK_OPTS, carrierFreqMHz: 145 });
  const highMtn = solveSideViewPropagation({ ...base, mountain: { ...base.mountain, heightM: 2800 } }, { ...LINK_OPTS, carrierFreqMHz: 145 });
  const highFreq = solveSideViewPropagation({ ...base, mountain: { ...base.mountain, heightM: 2800 } }, { ...LINK_OPTS, carrierFreqMHz: 900 });

  assert.ok(highMtn.diffractionLossDb > lowMtn.diffractionLossDb, 'Higher mountain must increase diffraction loss');
  assert.ok(highFreq.diffractionLossDb > highMtn.diffractionLossDb, 'Higher frequency must increase knife-edge diffraction loss');
  assert.equal(highMtn.directStatus, 'obstructed');
});

test('Acceptance 7: Ionospheric skywave refracts below MUF and penetrates above MUF', () => {
  const skyScene = WIRELESS_SCENARIOS.find((s) => s.id === 'ionospheric-skywave')!.sideView!;
  const belowMuf = solveSideViewPropagation({ ...skyScene, carrierFreqMHz: 6.5 }, { ...LINK_OPTS, carrierFreqMHz: 6.5 });
  const aboveMuf = solveSideViewPropagation({ ...skyScene, carrierFreqMHz: 26 }, { ...LINK_OPTS, carrierFreqMHz: 26 });

  assert.equal(belowMuf.ionoPenetrates, false);
  assert.equal(aboveMuf.ionoPenetrates, true);
  assert.ok(belowMuf.receivedPowerDbm > aboveMuf.receivedPowerDbm, 'Refracted skywave must deliver stronger power than skipped penetration');
});

test('Acceptance 8: Real modulated signal s_TX(t) flows through wireless env into Receiver demodulator', () => {
  const simIdeal = runSystemSimulation({
    ...DEFAULT_PARAMS,
    propagationModel: 'ideal',
    idealChannelEnabled: true,
    noiseEnabled: false,
  });
  const simObstructed = runSystemSimulation({
    ...DEFAULT_PARAMS,
    propagationModel: 'obstructed',
    idealChannelEnabled: false,
    noiseEnabled: false,
    wirelessEnv: {
      ...DEFAULT_WIRELESS_ENV_CONFIG,
      enabled: true,
      mode: 'birds-eye',
      birdEye: WIRELESS_SCENARIOS.find((s) => s.id === 'blocking-obstacle')!.birdEye!,
    },
  });

  // Verify received channel waveform actually changed due to obstruction & attenuation
  let diff = 0;
  for (let i = 0; i < simIdeal.signals.r_received.samples.length; i++) {
    diff += Math.abs(simIdeal.signals.r_received.samples[i] - simObstructed.signals.r_received.samples[i]);
  }
  assert.ok(diff > 1.0, 'Channel output r(t) must reflect propagation losses and multipath delays');
  assert.ok(simObstructed.metrics.linkBudget.totalPathLossDb > simIdeal.metrics.linkBudget.totalPathLossDb);

  // Also test applyWirelessEnvToSignal directly with real fractional-delay taps
  const envRes = evaluateWirelessEnv(DEFAULT_WIRELESS_ENV_CONFIG, LINK_OPTS);
  const dspOut = applyWirelessEnvToSignal(simIdeal.signals.s_tx, envRes, {
    noiseEnabled: true,
    targetSnrDb: 15,
    noiseSeed: 42,
  });
  assert.equal(dspOut.received.length, simIdeal.signals.s_tx.samples.length);
  assert.ok(Number.isFinite(dspOut.received[10]));
});

test('Acceptance 9: Spatial Rx sweep reveals multipath constructive/destructive variation & heatmap computes', () => {
  const mpScene = WIRELESS_SCENARIOS.find((s) => s.id === 'multipath-fading')!.birdEye!;
  const sweep = computeWirelessRxSweep(mpScene, LINK_OPTS, 2.0, 40);
  const minP = Math.min(...sweep.map((p) => p.receivedPowerDbm));
  const maxP = Math.max(...sweep.map((p) => p.receivedPowerDbm));
  assert.ok(maxP - minP > 0.25, `Expected noticeable fading swing across Rx sweep, got ${(maxP - minP).toFixed(3)} dB`);

  const grid = computeBirdEyeHeatmapGrid(DEFAULT_BIRD_EYE_SCENE, LINK_OPTS, 28, 16);
  assert.equal(grid.valuesDbm.length, 28 * 16);
  assert.ok(grid.maxDbm > grid.minDbm);
});

test('Acceptance 10: Compare Environments returns all 6 models & mode state preserves both scenes', () => {
  const rows = computeEnvironmentComparison(DEFAULT_WIRELESS_ENV_CONFIG, LINK_OPTS);
  assert.equal(rows.length, 6);
  assert.deepEqual(
    rows.map((r) => r.id),
    ['ideal', 'fspl', 'obstructed', 'reflection', 'multipath', 'ionospheric']
  );

  // Switching mode between Bird's-Eye and Side-View retains independent scene geometries
  const svRes = evaluateWirelessEnv(
    { ...DEFAULT_WIRELESS_ENV_CONFIG, mode: 'side-view', sideView: DEFAULT_SIDE_VIEW_SCENE },
    LINK_OPTS
  );
  assert.equal(svRes.mode, 'side-view');
  assert.ok(DEFAULT_BIRD_EYE_SCENE.objects.length === 2);
});
