import { LAB_BLOCK_CATALOG } from './catalog';
import type { LabBlockKind, LabNode, LabParamValue, LabWire } from './types';

export interface LabPresetExperiment {
  id: string;
  name: string;
  subtitle: string;
  nodes: LabNode[];
  wires: LabWire[];
  defaultWireId?: string;
}

export function createLabNode(
  kind: LabBlockKind,
  x: number,
  y: number,
  overrides?: {
    id?: string;
    label?: string;
    params?: Record<string, LabParamValue>;
  }
): LabNode {
  const def = LAB_BLOCK_CATALOG[kind];
  return {
    id: overrides?.id ?? `node-${kind}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    label: overrides?.label ?? def.shortName,
    x,
    y,
    width: def.defaultWidth,
    height: def.defaultHeight,
    rotation: 0,
    params: {
      ...def.defaultParams,
      ...(overrides?.params ?? {}),
    },
  };
}

export function createBlankWorkspace(): { nodes: LabNode[]; wires: LabWire[] } {
  return { nodes: [], wires: [] };
}

export const LAB_PRESET_EXPERIMENTS: LabPresetExperiment[] = [
  {
    id: 'complete-tx-rx',
    name: 'Complete Transmitter & Receiver',
    subtitle: 'Message + Local Carrier → AM Modulator → AWGN Channel → Demodulator → LPF Recovery',
    nodes: [
      createLabNode('sine', 25, 75, {
        id: 'n-msg',
        label: 'Input Signal / Message',
        params: { amplitude: 1.0, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
      }),
      createLabNode('cosine', 25, 240, {
        id: 'n-car',
        label: 'Local Oscillator / Carrier',
        params: { amplitude: 1.0, frequency: 15000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
      }),
      createLabNode('am-mod', 250, 145, {
        id: 'n-mod',
        label: 'Modulator Transmitter',
        params: { modIndex: 0.8, carrierAmplitude: 1.0, carrierFrequency: 15000, requireExternalCarrier: true },
      }),
      createLabNode('awgn-channel', 485, 145, {
        id: 'n-ch',
        label: 'Transmission Channel',
        params: { noiseEnabled: true, snrDb: 20, noisePowerGain: 1, seed: 42 },
      }),
      createLabNode('am-demod', 710, 145, {
        id: 'n-demod',
        label: 'Demodulator Receiver',
        params: { lpfCutoffHz: 2500, removeDc: true },
      }),
      createLabNode('filter', 940, 145, {
        id: 'n-lpf',
        label: 'Baseband LPF',
        params: { mode: 'lowpass', cutoffHz: 2200, bandwidthHz: 4000 },
      }),
      createLabNode('oscilloscope', 1155, 145, {
        id: 'n-scope',
        label: 'Recovered Output Scope',
        params: { timeWindowMs: 5 },
      }),
    ],
    wires: [
      { id: 'w-msg-mod', fromNodeId: 'n-msg', fromPortId: 'out', toNodeId: 'n-mod', toPortId: 'msg' },
      { id: 'w-car-mod', fromNodeId: 'n-car', fromPortId: 'out', toNodeId: 'n-mod', toPortId: 'carrier' },
      { id: 'w-mod-ch', fromNodeId: 'n-mod', fromPortId: 'out', toNodeId: 'n-ch', toPortId: 'in' },
      { id: 'w-ch-demod', fromNodeId: 'n-ch', fromPortId: 'out', toNodeId: 'n-demod', toPortId: 'in' },
      { id: 'w-demod-lpf', fromNodeId: 'n-demod', fromPortId: 'out', toNodeId: 'n-lpf', toPortId: 'in' },
      { id: 'w-lpf-scope', fromNodeId: 'n-lpf', fromPortId: 'out', toNodeId: 'n-scope', toPortId: 'in' },
    ],
    defaultWireId: 'w-mod-ch',
  },
  {
    id: 'basic-signal',
    name: 'Basic Signal Generation',
    subtitle: 'Sine Wave Generator → Amplifier → Low-Pass Filter → Oscilloscope & Spectrum',
    nodes: [
      createLabNode('sine', 50, 160, {
        id: 'b-sine',
        label: 'Sine Wave Gen',
        params: { amplitude: 2.0, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
      }),
      createLabNode('amplifier', 300, 160, {
        id: 'b-amp',
        label: 'Amplifier (3×)',
        params: { gain: 3.0, gainUnit: 'linear' },
      }),
      createLabNode('filter', 550, 160, {
        id: 'b-lpf',
        label: 'Smoothing LPF',
        params: { mode: 'lowpass', cutoffHz: 4000, bandwidthHz: 4000 },
      }),
      createLabNode('oscilloscope', 800, 100, {
        id: 'b-scope',
        label: 'Time Scope',
        params: { timeWindowMs: 5 },
      }),
      createLabNode('spectrum-analyzer', 800, 240, {
        id: 'b-spec',
        label: 'FFT Spectrum',
        params: { fftSize: '2048' },
      }),
    ],
    wires: [
      { id: 'bw-1', fromNodeId: 'b-sine', fromPortId: 'out', toNodeId: 'b-amp', toPortId: 'in' },
      { id: 'bw-2', fromNodeId: 'b-amp', fromPortId: 'out', toNodeId: 'b-lpf', toPortId: 'in' },
      { id: 'bw-3', fromNodeId: 'b-lpf', fromPortId: 'out', toNodeId: 'b-scope', toPortId: 'in' },
      { id: 'bw-4', fromNodeId: 'b-lpf', fromPortId: 'out', toNodeId: 'b-spec', toPortId: 'in' },
    ],
    defaultWireId: 'bw-2',
  },
  {
    id: 'amplitude-modulation',
    name: 'Amplitude Modulation',
    subtitle: '1 kHz Baseband + 15 kHz Local Carrier → AM Modulator → Scope & Spectrum',
    nodes: [
      createLabNode('sine', 50, 110, {
        id: 'am-msg',
        label: 'Message 1 kHz',
        params: { amplitude: 1.0, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
      }),
      createLabNode('cosine', 50, 270, {
        id: 'am-car',
        label: 'Carrier 15 kHz',
        params: { amplitude: 1.0, frequency: 15000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
      }),
      createLabNode('am-mod', 320, 170, {
        id: 'am-mod1',
        label: 'AM Modulator',
        params: { modIndex: 0.8, carrierAmplitude: 1.0, carrierFrequency: 15000, requireExternalCarrier: true },
      }),
      createLabNode('oscilloscope', 620, 110, {
        id: 'am-scope',
        label: 'AM Envelope Scope',
        params: { timeWindowMs: 5 },
      }),
      createLabNode('spectrum-analyzer', 620, 250, {
        id: 'am-spec',
        label: 'AM Spectrum',
        params: { fftSize: '2048' },
      }),
    ],
    wires: [
      { id: 'amw-1', fromNodeId: 'am-msg', fromPortId: 'out', toNodeId: 'am-mod1', toPortId: 'msg' },
      { id: 'amw-2', fromNodeId: 'am-car', fromPortId: 'out', toNodeId: 'am-mod1', toPortId: 'carrier' },
      { id: 'amw-3', fromNodeId: 'am-mod1', fromPortId: 'out', toNodeId: 'am-scope', toPortId: 'in' },
      { id: 'amw-4', fromNodeId: 'am-mod1', fromPortId: 'out', toNodeId: 'am-spec', toPortId: 'in' },
    ],
    defaultWireId: 'amw-3',
  },
  {
    id: 'frequency-modulation',
    name: 'Frequency Modulation',
    subtitle: '1 kHz Baseband → FM Modulator → FM Spectrum & FM Demodulator Recovery',
    nodes: [
      createLabNode('sine', 50, 170, {
        id: 'fm-msg',
        label: 'Message 1 kHz',
        params: { amplitude: 1.0, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
      }),
      createLabNode('fm-mod', 310, 170, {
        id: 'fm-mod1',
        label: 'FM Modulator',
        params: { carrierAmplitude: 1.0, carrierFrequency: 15000, freqSensitivity: 3000 },
      }),
      createLabNode('spectrum-analyzer', 590, 90, {
        id: 'fm-spec',
        label: 'Bessel Sidebands',
        params: { fftSize: '2048' },
      }),
      createLabNode('fm-demod', 590, 240, {
        id: 'fm-demod1',
        label: 'FM Demodulator',
        params: { freqSensitivity: 3000, lpfCutoffHz: 2500 },
      }),
      createLabNode('oscilloscope', 840, 240, {
        id: 'fm-scope',
        label: 'Recovered Baseband',
        params: { timeWindowMs: 5 },
      }),
    ],
    wires: [
      { id: 'fmw-1', fromNodeId: 'fm-msg', fromPortId: 'out', toNodeId: 'fm-mod1', toPortId: 'msg' },
      { id: 'fmw-2', fromNodeId: 'fm-mod1', fromPortId: 'out', toNodeId: 'fm-spec', toPortId: 'in' },
      { id: 'fmw-3', fromNodeId: 'fm-mod1', fromPortId: 'out', toNodeId: 'fm-demod1', toPortId: 'in' },
      { id: 'fmw-4', fromNodeId: 'fm-demod1', fromPortId: 'out', toNodeId: 'fm-scope', toPortId: 'in' },
    ],
    defaultWireId: 'fmw-2',
  },
  {
    id: 'amplitude-demodulation',
    name: 'Amplitude Demodulation',
    subtitle: 'Message + AM Modulator → Envelope Detector → Low-Pass Filter → Oscilloscope',
    nodes: [
      createLabNode('sine', 40, 170, {
        id: 'ad-msg',
        label: 'Message 1 kHz',
        params: { amplitude: 1.0, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
      }),
      createLabNode('am-mod', 280, 170, {
        id: 'ad-mod',
        label: 'AM Modulator',
        params: { modIndex: 0.75, carrierAmplitude: 1.5, carrierFrequency: 15000, requireExternalCarrier: false },
      }),
      createLabNode('envelope-detector', 530, 170, {
        id: 'ad-env',
        label: 'Envelope Detector',
        params: { rcTimeConstantMs: 0.15, removeDc: true },
      }),
      createLabNode('filter', 770, 170, {
        id: 'ad-lpf',
        label: 'Recovery LPF',
        params: { mode: 'lowpass', cutoffHz: 2500, bandwidthHz: 4000 },
      }),
      createLabNode('oscilloscope', 1000, 170, {
        id: 'ad-scope',
        label: 'Demodulated Output',
        params: { timeWindowMs: 5 },
      }),
    ],
    wires: [
      { id: 'adw-1', fromNodeId: 'ad-msg', fromPortId: 'out', toNodeId: 'ad-mod', toPortId: 'msg' },
      { id: 'adw-2', fromNodeId: 'ad-mod', fromPortId: 'out', toNodeId: 'ad-env', toPortId: 'in' },
      { id: 'adw-3', fromNodeId: 'ad-env', fromPortId: 'out', toNodeId: 'ad-lpf', toPortId: 'in' },
      { id: 'adw-4', fromNodeId: 'ad-lpf', fromPortId: 'out', toNodeId: 'ad-scope', toPortId: 'in' },
    ],
    defaultWireId: 'adw-4',
  },
  {
    id: 'channel-noise',
    name: 'Communication Channel with Noise',
    subtitle: 'AM Transmitter → AWGN Channel (Adjustable SNR) → Bandpass Filter → Display',
    nodes: [
      createLabNode('sine', 40, 170, {
        id: 'cn-msg',
        label: 'Baseband 1 kHz',
        params: { amplitude: 1.0, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
      }),
      createLabNode('am-mod', 280, 170, {
        id: 'cn-mod',
        label: 'AM Modulator',
        params: { modIndex: 0.85, carrierAmplitude: 1.0, carrierFrequency: 15000, requireExternalCarrier: false },
      }),
      createLabNode('awgn-channel', 530, 170, {
        id: 'cn-awgn',
        label: 'AWGN Channel',
        params: { noiseEnabled: true, snrDb: 12, noisePowerGain: 1, seed: 42 },
      }),
      createLabNode('bandpass-channel', 770, 110, {
        id: 'cn-bpf',
        label: 'RF Channel Filter',
        params: { centerFreqHz: 15000, bandwidthHz: 5000, attenuationDb: 1 },
      }),
      createLabNode('signal-display', 770, 260, {
        id: 'cn-disp',
        label: 'Noisy RX Telemetry',
        params: { precision: 2 },
      }),
    ],
    wires: [
      { id: 'cnw-1', fromNodeId: 'cn-msg', fromPortId: 'out', toNodeId: 'cn-mod', toPortId: 'msg' },
      { id: 'cnw-2', fromNodeId: 'cn-mod', fromPortId: 'out', toNodeId: 'cn-awgn', toPortId: 'in' },
      { id: 'cnw-3', fromNodeId: 'cn-awgn', fromPortId: 'out', toNodeId: 'cn-bpf', toPortId: 'in' },
      { id: 'cnw-4', fromNodeId: 'cn-awgn', fromPortId: 'out', toNodeId: 'cn-disp', toPortId: 'in' },
    ],
    defaultWireId: 'cnw-3',
  },
  {
    id: 'sampling-pcm-line',
    name: 'Sampling, Quantization & PCM Link',
    subtitle: 'Analog Sine → Flat-Top Sampler → Uniform Quantizer → PCM Encoder → Manchester Line Code',
    nodes: [
      createLabNode('sine', 25, 160, {
        id: 'sp-sine',
        label: 'Analog Message',
        params: { amplitude: 1.8, frequency: 600, phaseDeg: 0, dcOffset: 0, fs: '100000' },
      }),
      createLabNode('flat-top-sampler', 260, 160, {
        id: 'sp-smp',
        label: 'Flat-Top Sampler',
        params: { sampleRateHz: 6000, dutyCycle: 0.35, phaseDeg: 0 },
      }),
      createLabNode('uniform-quantizer', 500, 160, {
        id: 'sp-q',
        label: 'Uniform Quantizer (3-bit)',
        params: { bits: 3, minAmp: -2, maxAmp: 2 },
      }),
      createLabNode('pcm-encoder', 745, 160, {
        id: 'sp-pcm',
        label: 'PCM Encoder',
        params: { bits: 3, minAmp: -2, maxAmp: 2 },
      }),
      createLabNode('line-encoder', 985, 160, {
        id: 'sp-line',
        label: 'Manchester Line Coder',
        params: { scheme: 'Manchester', amplitude: 1 },
      }),
    ],
    wires: [
      { id: 'spw-1', fromNodeId: 'sp-sine', fromPortId: 'out', toNodeId: 'sp-smp', toPortId: 'in' },
      { id: 'spw-2', fromNodeId: 'sp-smp', fromPortId: 'out', toNodeId: 'sp-q', toPortId: 'in' },
      { id: 'spw-3', fromNodeId: 'sp-q', fromPortId: 'out', toNodeId: 'sp-pcm', toPortId: 'in' },
      { id: 'spw-4', fromNodeId: 'sp-pcm', fromPortId: 'out', toNodeId: 'sp-line', toPortId: 'in' },
    ],
    defaultWireId: 'spw-2',
  },
  {
    id: 'complete-digital-chain',
    name: 'Complete Digital Communication Chain',
    subtitle: 'Analog → Sampler → Quantizer → PCM → QPSK Mod → AWGN → QPSK Demod → PCM Dec → Recon LPF',
    nodes: [
      createLabNode('sine', 20, 150, {
        id: 'dc-src',
        label: 'Analog Source',
        params: { amplitude: 1.5, frequency: 500, phaseDeg: 0, dcOffset: 0, fs: '100000' },
      }),
      createLabNode('sample-hold', 240, 150, {
        id: 'dc-smp',
        label: 'Sample & Hold',
        params: { sampleRateHz: 5000, phaseDeg: 0 },
      }),
      createLabNode('mid-tread-quantizer', 460, 150, {
        id: 'dc-q',
        label: 'Mid-Tread Quantizer',
        params: { bits: 3, minAmp: -2, maxAmp: 2 },
      }),
      createLabNode('pcm-encoder', 680, 150, {
        id: 'dc-pcm-enc',
        label: 'PCM Encoder',
        params: { bits: 3, minAmp: -2, maxAmp: 2 },
      }),
      createLabNode('qpsk-mod', 900, 150, {
        id: 'dc-mod',
        label: 'QPSK Modulator',
        params: { carrierAmplitude: 2, carrierFrequency: 8000, phaseDeg: 0, bitSequence: '101100100110' },
      }),
      createLabNode('awgn-channel', 1120, 150, {
        id: 'dc-ch',
        label: 'AWGN Channel',
        params: { noiseEnabled: true, snrDb: 14, noisePowerGain: 1, seed: 42 },
      }),
      createLabNode('qpsk-demod', 900, 310, {
        id: 'dc-demod',
        label: 'QPSK Demodulator',
        params: { carrierFrequency: 8000 },
      }),
      createLabNode('pcm-decoder', 680, 310, {
        id: 'dc-pcm-dec',
        label: 'PCM Decoder',
        params: { bits: 3, minAmp: -2, maxAmp: 2 },
      }),
      createLabNode('reconstruction-filter', 460, 310, {
        id: 'dc-recon',
        label: 'Reconstruction LPF',
        params: { cutoffHz: 2000, gainCompensation: true },
      }),
      createLabNode('oscilloscope', 240, 310, {
        id: 'dc-scope',
        label: 'Reconstructed Output',
        params: { timeWindowMs: 10 },
      }),
    ],
    wires: [
      { id: 'dcw-1', fromNodeId: 'dc-src', fromPortId: 'out', toNodeId: 'dc-smp', toPortId: 'in' },
      { id: 'dcw-2', fromNodeId: 'dc-smp', fromPortId: 'out', toNodeId: 'dc-q', toPortId: 'in' },
      { id: 'dcw-3', fromNodeId: 'dc-q', fromPortId: 'out', toNodeId: 'dc-pcm-enc', toPortId: 'in' },
      { id: 'dcw-4', fromNodeId: 'dc-pcm-enc', fromPortId: 'out', toNodeId: 'dc-mod', toPortId: 'in' },
      { id: 'dcw-5', fromNodeId: 'dc-mod', fromPortId: 'out', toNodeId: 'dc-ch', toPortId: 'in' },
      { id: 'dcw-6', fromNodeId: 'dc-ch', fromPortId: 'out', toNodeId: 'dc-demod', toPortId: 'in' },
      { id: 'dcw-7', fromNodeId: 'dc-demod', fromPortId: 'out', toNodeId: 'dc-pcm-dec', toPortId: 'in' },
      { id: 'dcw-8', fromNodeId: 'dc-pcm-dec', fromPortId: 'out', toNodeId: 'dc-recon', toPortId: 'in' },
      { id: 'dcw-9', fromNodeId: 'dc-recon', fromPortId: 'out', toNodeId: 'dc-scope', toPortId: 'in' },
    ],
    defaultWireId: 'dcw-5',
  },
];

