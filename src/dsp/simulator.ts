import { runChannel } from './channel';
import { runDemodulation } from './demodulation';
import { runModulation } from './modulation';
import { applyLowPassFilter, applyPreEmphasis, generateMessageSignal } from './signals';
import type { SignalConnection, SignalData, SimulationParams, SimulationResult } from './types';

export const DEFAULT_PARAMS: SimulationParams = {
  waveform: 'sine',
  messageAmplitude: 1.0,
  messageFrequency: 20,
  messagePhaseDeg: 0,
  multitoneTones: [
    { amplitude: 1.0, frequency: 12, phaseDeg: 0 },
    { amplitude: 0.6, frequency: 28, phaseDeg: 45 },
    { amplitude: 0.4, frequency: 48, phaseDeg: 90 },
  ],
  pulseDutyCycle: 0.35,
  preEmphasisEnabled: false,
  inputGain: 1.0,

  fs: 4096,
  sampleCount: 2048,

  modulationType: 'AM',
  modulatorArch: 'am-standard',
  carrierAmplitude: 2.0,
  carrierFrequency: 250,
  carrierPhaseDeg: 0,
  amModIndex: 0.8,
  fmFreqDeviation: 60,
  pmPhaseSensitivity: 1.5,
  ssbSideband: 'USB',
  bitRateBps: 40,

  powerAmpClass: 'Class A',
  powerAmpGainDb: 6,

  channelMedium: 'wireless-fspl',
  distanceKm: 10,
  rfCarrierFreqMHz: 100,
  txPowerDbm: 40,
  txAntennaGainDbi: 15,
  rxAntennaGainDbi: 12,
  rxSensitivityDbm: -95,
  cableLengthM: 50,
  atmosphericLossDb: 1.2,
  temperatureK: 290,
  noiseType: 'white',
  snrDb: 22.4,
  useLinkBudgetSnr: false,
  noiseEnabled: true,
  noiseSeed: 1337,
  multipathEnabled: false,
  multipathDelayMs: 2.5,
  multipathGain: 0.35,

  demodulatorArch: 'am-envelope',
  matchTxModulation: true,
  rfGainDb: 25,
  ifGainDb: 40,
  ifFreqHz: 100,
  noiseFigureDb: 4.5,
  agcEnabled: true,
  lpfCutoffHz: 50,
  rcTimeConstantMs: 12,
  loPhaseErrorDeg: 0,
  loFreqOffsetHz: 0,
  pllLoopBandwidthHz: 45,
  deEmphasisEnabled: false,
  superhetEnabled: false,

  inputMode: 'analog',
  txCategory: 'analog',
  samplingEnabled: true,
  samplingMode: 'sample-hold',
  samplingFreqHz: 256,
  quantizationEnabled: true,
  quantizerBits: 4,
  quantizerMode: 'uniform',
  pcmEncodingEnabled: true,
  actualCarrierFreqHz: 250,
  audioSampleRateHz: 48000,
  videoFps: 30,
};

export function runSystemSimulation(params: SimulationParams): SimulationResult {
  // 1-2. Information Source & Input Transducer
  const rawMessage = generateMessageSignal(params);

  // 3. Input Signal Processing (Gain + Optional Pre-emphasis / Anti-aliasing LPF)
  const n = rawMessage.samples.length;
  let processedSamples: Float64Array = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    processedSamples[i] = rawMessage.samples[i] * params.inputGain;
  }
  if (params.preEmphasisEnabled) {
    processedSamples = applyPreEmphasis(processedSamples, params.fs, 40);
  }
  const processedMessage: SignalData = {
    samples: processedSamples,
    time: rawMessage.time,
    fs: rawMessage.fs,
    metadata: {
      id: 'm_processed',
      label: 'Processed Baseband Signal m_p(t)',
      equation: params.preEmphasisEnabled
        ? `m_p(t) = PreEmphasis{${params.inputGain.toFixed(2)}·m(t)}`
        : `m_p(t) = ${params.inputGain.toFixed(2)}·m(t)`,
      units: 'V',
      domainHint: 'baseband',
      messageFreqHz: params.messageFrequency,
      bandwidthHz: rawMessage.metadata.bandwidthHz,
    },
  };

  // 4-5. Modulator & Transmitter (BPF + RF Power Amplifier)
  const modOut = runModulation(processedMessage, params);

  // Power Amplifier nonlinearity & gain model
  const paLinearGain = Math.pow(10, params.powerAmpGainDb / 20);
  const paDisplayScale = paLinearGain * 0.5;
  const txOutSamples = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let v = modOut.modulated.samples[i] * paDisplayScale;
    if (params.powerAmpClass === 'Class B') {
      // Crossover nonlinearity distortion slightly visible at low amplitudes
      if (Math.abs(v) < 0.05) v *= 0.65;
    } else if (params.powerAmpClass === 'Class C') {
      // Soft saturation peaks (requires tank BPF in practice)
      v = Math.tanh(v * 0.45) / 0.45;
    }
    txOutSamples[i] = v;
  }

  const txSignal: SignalData = {
    samples: txOutSamples,
    time: modOut.modulated.time,
    fs: modOut.modulated.fs,
    referenceSamples: modOut.modulated.referenceSamples,
    referenceLabel: modOut.modulated.referenceLabel,
    iqConstellation: modOut.modulated.iqConstellation,
    metadata: {
      id: 's_tx',
      label: `Transmitted RF Signal s_TX(t) (${params.powerAmpClass})`,
      equation: `s_TX(t) = G_PA(${params.powerAmpGainDb.toFixed(0)} dB) · s_mod(t)`,
      units: 'V',
      domainHint: modOut.modulated.metadata.domainHint,
      carrierFreqHz: params.actualCarrierFreqHz ?? params.carrierFrequency,
      messageFreqHz: params.messageFrequency,
      bandwidthHz: modOut.theoreticalBandwidthHz,
      modulationIndex: modOut.modulated.metadata.modulationIndex,
      notes: modOut.modulated.metadata.notes,
    },
  };

  // 6-7. Communication Channel & Noise Generator
  const chanOut = runChannel(txSignal, params, modOut.theoreticalBandwidthHz);

  // 8-9. Receiver & Demodulator
  const demodOut = runDemodulation(chanOut.received, rawMessage, params);

  // 10-11. Output Signal Processing (Audio/Display Smoothing LPF) & Destination
  const destSamples = applyLowPassFilter(
    demodOut.recovered.samples,
    params.fs,
    Math.max(params.messageFrequency * 3.5, params.lpfCutoffHz * 1.4)
  );
  const destinationSignal: SignalData = {
    samples: destSamples,
    time: demodOut.recovered.time,
    fs: demodOut.recovered.fs,
    referenceSamples: rawMessage.samples,
    referenceLabel: 'Original Input m(t)',
    metadata: {
      id: 'y_dest',
      label: 'Destination Output Signal y(t)',
      equation: 'y(t) = LPF_out{m̂(t)}',
      units: 'V',
      domainHint: 'baseband',
      messageFreqHz: params.messageFrequency,
      bandwidthHz: params.messageFrequency,
    },
  };

  const signals: Record<string, SignalData> = {
    m_raw: rawMessage,
    m_processed: processedMessage,
    c_carrier: modOut.carrier,
    s_mod: modOut.modulated,
    s_tx: txSignal,
    s_attenuated: chanOut.attenuated,
    n_channel: chanOut.noise,
    r_received: chanOut.received,
    m_recovered: demodOut.recovered,
    y_dest: destinationSignal,
    ...modOut.intermediates,
    ...demodOut.intermediates,
  };

  const connections: SignalConnection[] = [
    {
      id: 'conn-source-transducer',
      label: 'Information m(t)',
      fromBlock: 'info-source',
      toBlock: 'input-transducer',
      signal: rawMessage,
    },
    {
      id: 'conn-transducer-proc',
      label: 'Transduced m(t)',
      fromBlock: 'input-transducer',
      toBlock: 'input-processing',
      signal: rawMessage,
    },
    {
      id: 'conn-proc-mod',
      label: 'Processed m_p(t)',
      fromBlock: 'input-processing',
      toBlock: 'modulator',
      signal: processedMessage,
    },
    {
      id: 'conn-mod-tx',
      label: 'Modulated s(t)',
      fromBlock: 'modulator',
      toBlock: 'transmitter',
      signal: modOut.modulated,
    },
    {
      id: 'conn-tx-channel',
      label: 'Transmitted s_TX(t)',
      fromBlock: 'transmitter',
      toBlock: 'channel',
      signal: txSignal,
    },
    {
      id: 'conn-noise-channel',
      label: 'Noise n(t)',
      fromBlock: 'noise-generator',
      toBlock: 'channel',
      signal: chanOut.noise,
    },
    {
      id: 'conn-channel-rx',
      label: 'Received r(t)',
      fromBlock: 'channel',
      toBlock: 'receiver',
      signal: chanOut.received,
    },
    {
      id: 'conn-rx-demod',
      label: 'Conditioned r_RF(t)',
      fromBlock: 'receiver',
      toBlock: 'demodulator',
      signal: demodOut.intermediates['rx_rf_amp'] ?? chanOut.received,
    },
    {
      id: 'conn-demod-outproc',
      label: 'Recovered m̂(t)',
      fromBlock: 'demodulator',
      toBlock: 'output-processing',
      signal: demodOut.recovered,
    },
    {
      id: 'conn-outproc-dest',
      label: 'Final Output y(t)',
      fromBlock: 'output-processing',
      toBlock: 'destination',
      signal: destinationSignal,
    },
  ];

  return {
    params,
    signals,
    connections,
    metrics: {
      amModulationIndex: modOut.amModulationIndex,
      isOvermodulated: modOut.isOvermodulated,
      fmBeta: modOut.fmBeta,
      pmDeltaPhi: modOut.pmDeltaPhi,
      carsonBandwidthHz: modOut.carsonBandwidthHz,
      theoreticalBandwidthHz: modOut.theoreticalBandwidthHz,
      amPowerEfficiencyPct: modOut.amPowerEfficiencyPct,
      preDetectionSnrDb: chanOut.effectiveSnrDb,
      postDetectionSnrDb: demodOut.postDetectionSnrDb,
      reconstructionRmse: demodOut.reconstructionRmse,
      reconstructionCorrelation: demodOut.reconstructionCorrelation,
      costasPhaseErrorDeg: demodOut.costasPhaseErrorDeg,
      linkBudget: chanOut.linkBudget,
    },
  };
}
