import assert from 'node:assert/strict';
import test from 'node:test';
import { LAB_CATALOG_LIST } from './catalog';
import { simulateLabGraph, validateWireConnection } from './engine';
import { compileSignalExpression } from './mathParser';
import { createLabNode, LAB_PRESET_EXPERIMENTS } from './presets';
import type { LabWire } from './types';

function pearsonCorr(a: Float64Array, b: Float64Array): number {
  const n = Math.min(a.length, b.length);
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const den = Math.sqrt(denA * denB);
  return den > 1e-12 ? num / den : 0;
}

test('Safe math parser evaluates valid time expressions and rejects unsafe tokens', () => {
  const valid = compileSignalExpression('2*sin(2*pi*1000*t) + 0.5*cos(2*pi*2000*t)');
  assert.ok(Math.abs(valid(0) - 0.5) < 1e-9);

  assert.throws(() => compileSignalExpression('window.alert(1)'));
});

test('Acceptance Test 1: Sine Wave Generator 2V 1kHz produces exact amplitude and frequency', () => {
  const sine = createLabNode('sine', 40, 100, {
    id: 's1',
    params: { amplitude: 2, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
  });
  const scope = createLabNode('oscilloscope', 280, 100, { id: 'sc1' });
  const wires: LabWire[] = [
    { id: 'w1', fromNodeId: 's1', fromPortId: 'out', toNodeId: 'sc1', toPortId: 'in' },
  ];

  const res = simulateLabGraph([sine, scope], wires);
  assert.equal(res.hasErrors, false);
  const w1 = res.wireSignals['w1'];
  assert.ok(w1, 'Wire signal computed');
  assert.ok(Math.abs(w1.stats.peakV - 2.0) < 0.02, `Expected ~2V peak, got ${w1.stats.peakV}`);
  assert.ok(Math.abs(w1.stats.dominantFreqHz - 1000) < 5, `Expected ~1000Hz, got ${w1.stats.dominantFreqHz}`);
});

test('Acceptance Test 2: Amplifier gain = 3 scales 2V sine to 6V on output wire', () => {
  const sine = createLabNode('sine', 40, 100, {
    id: 's1',
    params: { amplitude: 2, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
  });
  const amp = createLabNode('amplifier', 240, 100, {
    id: 'a1',
    params: { gain: 3, gainUnit: 'linear' },
  });
  const scope = createLabNode('oscilloscope', 440, 100, { id: 'sc1' });
  const wires: LabWire[] = [
    { id: 'w-in', fromNodeId: 's1', fromPortId: 'out', toNodeId: 'a1', toPortId: 'in' },
    { id: 'w-out', fromNodeId: 'a1', fromPortId: 'out', toNodeId: 'sc1', toPortId: 'in' },
  ];

  const res = simulateLabGraph([sine, amp, scope], wires);
  assert.ok(Math.abs(res.wireSignals['w-in'].stats.peakV - 2.0) < 0.02);
  assert.ok(Math.abs(res.wireSignals['w-out'].stats.peakV - 6.0) < 0.05, `Expected 6V, got ${res.wireSignals['w-out'].stats.peakV}`);
});

test('Acceptance Test 3: AM Modulator with connected message and carrier produces exact AM envelope', () => {
  const msg = createLabNode('sine', 40, 100, {
    id: 'msg',
    params: { amplitude: 1.5, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
  });
  const car = createLabNode('cosine', 40, 250, {
    id: 'car',
    params: { amplitude: 1.0, frequency: 15000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
  });
  const mod = createLabNode('am-mod', 260, 160, {
    id: 'mod',
    params: { modIndex: 0.7, carrierAmplitude: 2.0, carrierFrequency: 15000, requireExternalCarrier: true },
  });
  const scope = createLabNode('oscilloscope', 480, 160, { id: 'sc' });
  const wires: LabWire[] = [
    { id: 'w-m', fromNodeId: 'msg', fromPortId: 'out', toNodeId: 'mod', toPortId: 'msg' },
    { id: 'w-c', fromNodeId: 'car', fromPortId: 'out', toNodeId: 'mod', toPortId: 'carrier' },
    { id: 'w-am', fromNodeId: 'mod', fromPortId: 'out', toNodeId: 'sc', toPortId: 'in' },
  ];

  const res = simulateLabGraph([msg, car, mod, scope], wires);
  assert.equal(res.hasErrors, false);
  const amStats = res.wireSignals['w-am'].stats;
  // Peak should equal Ac * (1 + mu) = 2 * (1 + 0.7) = 3.4 V
  assert.ok(Math.abs(amStats.peakV - 3.4) < 0.08, `Expected ~3.4V AM peak, got ${amStats.peakV}`);
  assert.ok(Math.abs(amStats.dominantFreqHz - 15000) < 30, `Expected ~15kHz carrier, got ${amStats.dominantFreqHz}`);
});

test('Acceptance Test 4: AWGN Channel increases noise floor when SNR is lowered', () => {
  const msg = createLabNode('sine', 40, 100, {
    id: 'msg',
    params: { amplitude: 1.0, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
  });
  const mod = createLabNode('am-mod', 240, 100, {
    id: 'mod',
    params: { modIndex: 0.8, carrierAmplitude: 1.0, carrierFrequency: 15000, requireExternalCarrier: false },
  });
  const chHigh = createLabNode('awgn-channel', 460, 100, {
    id: 'ch',
    params: { noiseEnabled: true, snrDb: 35, noisePowerGain: 1, seed: 42 },
  });
  const scope = createLabNode('oscilloscope', 680, 100, { id: 'sc' });
  const wires: LabWire[] = [
    { id: 'w-1', fromNodeId: 'msg', fromPortId: 'out', toNodeId: 'mod', toPortId: 'msg' },
    { id: 'w-2', fromNodeId: 'mod', fromPortId: 'out', toNodeId: 'ch', toPortId: 'in' },
    { id: 'w-3', fromNodeId: 'ch', fromPortId: 'out', toNodeId: 'sc', toPortId: 'in' },
  ];

  const clean = simulateLabGraph([msg, mod, chHigh, scope], wires).wireSignals['w-3'].signal.samples;
  const chLow = { ...chHigh, params: { ...chHigh.params, snrDb: 3 } };
  const noisy = simulateLabGraph([msg, mod, chLow, scope], wires).wireSignals['w-3'].signal.samples;
  const modOut = simulateLabGraph([msg, mod, chHigh, scope], wires).wireSignals['w-2'].signal.samples;

  let errHigh = 0;
  let errLow = 0;
  for (let i = 0; i < modOut.length; i++) {
    errHigh += (clean[i] - modOut[i]) ** 2;
    errLow += (noisy[i] - modOut[i]) ** 2;
  }
  assert.ok(errLow > errHigh * 50, `Expected much higher noise energy at 3 dB vs 35 dB`);
});

test('Acceptance Test 5: Demodulator + Low-Pass Filter recovers baseband message cleanly', () => {
  const preset = LAB_PRESET_EXPERIMENTS.find((p) => p.id === 'amplitude-demodulation')!;
  const res = simulateLabGraph(preset.nodes, preset.wires);
  assert.equal(res.hasErrors, false);

  const origMsg = res.wireSignals['adw-1'].signal.samples;
  const recovered = res.wireSignals['adw-4'].signal.samples;
  const corr = pearsonCorr(origMsg, recovered);
  assert.ok(corr > 0.9, `Expected correlation > 0.9 between message and demodulated output, got ${corr}`);
  assert.ok(Math.abs(res.wireSignals['adw-4'].stats.dominantFreqHz - 1000) < 20);
});

test('Acceptance Test 6 & 7: Upstream frequency change propagates downstream and different wires carry distinct signals', () => {
  const preset = LAB_PRESET_EXPERIMENTS.find((p) => p.id === 'complete-tx-rx')!;
  const res1 = simulateLabGraph(preset.nodes, preset.wires);

  // Test 7: Each wire carries distinct calculated signal stats
  const msgStats = res1.wireSignals['w-msg-mod'].stats;
  const modStats = res1.wireSignals['w-mod-ch'].stats;
  const recStats = res1.wireSignals['w-lpf-scope'].stats;
  assert.ok(Math.abs(msgStats.dominantFreqHz - 1000) < 10);
  assert.ok(Math.abs(modStats.dominantFreqHz - 15000) < 30);
  assert.ok(Math.abs(recStats.dominantFreqHz - 1000) < 25);

  // Test 6: Update upstream Sine frequency from 1 kHz to 2 kHz
  const updatedNodes = preset.nodes.map((n) =>
    n.id === 'n-msg' ? { ...n, params: { ...n.params, frequency: 2000 } } : n
  );
  const res2 = simulateLabGraph(updatedNodes, preset.wires);
  assert.ok(Math.abs(res2.wireSignals['w-msg-mod'].stats.dominantFreqHz - 2000) < 15);
  assert.ok(Math.abs(res2.wireSignals['w-lpf-scope'].stats.dominantFreqHz - 2000) < 35);
});

test('Connection validation blocks cycles and incompatible carrier wiring', () => {
  const sine = createLabNode('sine', 40, 100, { id: 's1' });
  const amp = createLabNode('amplifier', 240, 100, { id: 'a1' });
  const noise = createLabNode('noise-gen', 40, 260, { id: 'n1' });
  const mod = createLabNode('am-mod', 260, 260, { id: 'm1' });

  const existingWires: LabWire[] = [
    { id: 'w1', fromNodeId: 's1', fromPortId: 'out', toNodeId: 'a1', toPortId: 'in' },
  ];

  // Direct cycle amp -> amp
  const selfConn = validateWireConnection([sine, amp], existingWires, {
    fromNodeId: 'a1',
    fromPortId: 'out',
    toNodeId: 'a1',
    toPortId: 'in',
  });
  assert.equal(selfConn.valid, false);

  // Noise generator into modulator carrier port should be rejected
  const badRole = validateWireConnection([noise, mod], [], {
    fromNodeId: 'n1',
    fromPortId: 'out',
    toNodeId: 'm1',
    toPortId: 'carrier',
  });
  assert.equal(badRole.valid, false);
});

test('Modulator and Demodulator categories are strictly separated', () => {
  const digitalMods = LAB_CATALOG_LIST.filter((d) => d.category === 'digital-mod');
  const digitalDemods = LAB_CATALOG_LIST.filter((d) => d.category === 'digital-demod');
  const analogMods = LAB_CATALOG_LIST.filter((d) => d.category === 'modulation');
  const analogDemods = LAB_CATALOG_LIST.filter((d) => d.category === 'demodulation');

  assert.equal(digitalMods.length, 6);
  assert.equal(digitalDemods.length, 6);

  for (const d of [...digitalMods, ...analogMods]) {
    assert.ok(!d.kind.includes('demod'), `Modulator category must not contain demodulator block ${d.kind}`);
  }
  for (const d of [...digitalDemods, ...analogDemods]) {
    assert.ok(!d.kind.endsWith('-mod'), `Demodulator category must not contain modulator block ${d.kind}`);
  }
});

test('End-to-end FSK Lab chain recovers exact bits and fails when demodulator frequencies are swapped', () => {
  const bitsNode = createLabNode('binary-source', 20, 100, {
    id: 'src',
    params: { bitSequence: '10110010', amplitude: 1, fs: '100000' },
  });
  const modNode = createLabNode('fsk-mod', 240, 100, {
    id: 'mod',
    params: { carrierAmplitude: 2, fskSpaceFreq: 4000, fskMarkFreq: 10000, bitSequence: '10110010' },
  });
  const chNode = createLabNode('awgn-channel', 460, 100, {
    id: 'ch',
    params: { noiseEnabled: true, snrDb: 28, noisePowerGain: 1, seed: 42 },
  });
  const demodNode = createLabNode('fsk-demod', 680, 100, {
    id: 'demod',
    params: { mode: 'coherent', fskSpaceFreq: 4000, fskMarkFreq: 10000, phaseDeg: 0, numBits: 8 },
  });
  const scopeNode = createLabNode('oscilloscope', 900, 100, { id: 'sc' });

  const wires: LabWire[] = [
    { id: 'w1', fromNodeId: 'src', fromPortId: 'out', toNodeId: 'mod', toPortId: 'in' },
    { id: 'w2', fromNodeId: 'mod', fromPortId: 'out', toNodeId: 'ch', toPortId: 'in' },
    { id: 'w3', fromNodeId: 'ch', fromPortId: 'out', toNodeId: 'demod', toPortId: 'in' },
    { id: 'w4', fromNodeId: 'demod', fromPortId: 'out', toNodeId: 'sc', toPortId: 'in' },
  ];

  const matched = simulateLabGraph([bitsNode, modNode, chNode, demodNode, scopeNode], wires);
  assert.equal(matched.hasErrors, false);
  const outMatched = matched.wireSignals['w4'].signal;
  assert.deepEqual(outMatched.recoveredBits, [1, 0, 1, 1, 0, 0, 1, 0]);
  assert.equal(outMatched.ber, 0);

  // Swap demodulator frequencies — BER must spike to 1.0
  const mismatchedDemod = {
    ...demodNode,
    params: { ...demodNode.params, fskSpaceFreq: 10000, fskMarkFreq: 4000 },
  };
  const mismatched = simulateLabGraph([bitsNode, modNode, chNode, mismatchedDemod, scopeNode], wires);
  assert.equal(mismatched.wireSignals['w4'].signal.ber, 1);
});

test('All 11 dedicated adaptive output blocks pass through live signal data and Lab channels honor idealChannel', () => {
  const outputKinds = [
    'time-output',
    'freq-output',
    'audio-output',
    'binary-output',
    'sampled-output',
    'quantized-output',
    'reconstructed-output',
    'constellation-output',
    'eye-output',
    'video-output',
    'fft2d-output',
  ] as const;

  const sine = createLabNode('sine', 20, 100, {
    id: 's1',
    params: { amplitude: 2.5, frequency: 1200, phaseDeg: 0, dcOffset: 0, fs: '100000' },
  });
  const ch = createLabNode('awgn-channel', 220, 100, {
    id: 'ch1',
    params: { idealChannel: true, noiseEnabled: true, snrDb: 0, noisePowerGain: 2, seed: 42 },
  });
  const outNodes = outputKinds.map((kind, i) =>
    createLabNode(kind, 460, i * 120, { id: `out-${i}` })
  );
  const wires: LabWire[] = [
    { id: 'w-src-ch', fromNodeId: 's1', fromPortId: 'out', toNodeId: 'ch1', toPortId: 'in' },
    ...outNodes.map((n, i) => ({
      id: `w-ch-${i}`,
      fromNodeId: 'ch1',
      fromPortId: 'out',
      toNodeId: n.id,
      toPortId: 'in',
    })),
  ];

  const res = simulateLabGraph([sine, ch, ...outNodes], wires);
  assert.equal(res.hasErrors, false);

  // Verify idealChannel bypassed noise identically
  const srcSamples = res.wireSignals['w-src-ch'].signal.samples;
  for (let i = 0; i < outNodes.length; i++) {
    const outRes = res.nodeResults[outNodes[i].id];
    assert.ok(outRes.primarySignal, `${outputKinds[i]} must expose live connected signal`);
    assert.deepEqual(outRes.primarySignal.samples, srcSamples);
    assert.ok(Math.abs(outRes.primaryStats!.peakV - 2.5) < 0.05);
  }
});

