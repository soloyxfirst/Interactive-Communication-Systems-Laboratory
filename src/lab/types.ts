import type { SignalData } from '../dsp/types';

export type LabBlockCategory =
  | 'sources'
  | 'processing'
  | 'sampling'
  | 'modulation'
  | 'digital-mod'
  | 'digital-demod'
  | 'demodulation'
  | 'channel'
  | 'measurement';

export type LabBlockKind =
  | 'sine'
  | 'cosine'
  | 'square'
  | 'triangle'
  | 'pulse'
  | 'dc'
  | 'audio-input'
  | 'custom-input'
  | 'binary-source'
  | 'amplifier'
  | 'attenuator'
  | 'adder'
  | 'subtractor'
  | 'multiplier'
  | 'integrator'
  | 'differentiator'
  | 'filter'
  | 'noise-gen'
  // Sampling & Digital Conversion
  | 'ideal-sampler'
  | 'natural-sampler'
  | 'flat-top-sampler'
  | 'sample-hold'
  | 'reconstruction-filter'
  | 'uniform-quantizer'
  | 'non-uniform-quantizer'
  | 'mid-rise-quantizer'
  | 'mid-tread-quantizer'
  | 'pcm-encoder'
  | 'pcm-decoder'
  | 'line-encoder'
  | 'line-decoder'
  // Analog Modulation
  | 'am-mod'
  | 'dsb-sc-mod'
  | 'ssb-mod'
  | 'fm-mod'
  | 'pm-mod'
  // Digital Modulation & Demodulation
  | 'ask-mod'
  | 'ask-demod'
  | 'fsk-mod'
  | 'fsk-demod'
  | 'bpsk-mod'
  | 'bpsk-demod'
  | 'dpsk-mod'
  | 'dpsk-demod'
  | 'qpsk-mod'
  | 'qpsk-demod'
  | 'qam-mod'
  | 'qam-demod'
  // Analog Demodulation
  | 'am-demod'
  | 'envelope-detector'
  | 'coherent-detector'
  | 'fm-demod'
  | 'pm-demod'
  // Channel
  | 'awgn-channel'
  | 'bandpass-channel'
  | 'lowpass-channel'
  | 'attenuation-channel'
  | 'custom-channel'
  | 'fspl-channel'
  | 'ionospheric-channel'
  | 'multipath-2d-channel'
  | 'rayleigh-channel'
  | 'rician-channel'
  // Measurement
  | 'oscilloscope'
  | 'spectrum-analyzer'
  | 'signal-display'
  | 'frequency-counter'
  | 'time-output'
  | 'freq-output'
  | 'audio-output'
  | 'binary-output'
  | 'sampled-output'
  | 'quantized-output'
  | 'reconstructed-output'
  | 'constellation-output'
  | 'eye-output'
  | 'video-output'
  | 'fft2d-output';

export type PortSignalRole =
  | 'any'
  | 'baseband'
  | 'carrier'
  | 'passband'
  | 'noise'
  | 'sampled'
  | 'quantized'
  | 'binary'
  | 'digital-waveform';

export interface LabPortSchema {
  id: string;
  label: string;
  direction: 'in' | 'out';
  required?: boolean;
  acceptsRoles?: PortSignalRole[];
  emitsRole?: PortSignalRole;
}

export type LabParamControlType = 'range' | 'number' | 'select' | 'boolean' | 'text' | 'audio-upload';

export interface LabParamSchema {
  key: string;
  label: string;
  type: LabParamControlType;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: Array<{ value: string; label: string }>;
  help?: string;
}

export type LabParamValue = number | string | boolean;

export interface LabBlockDefinition {
  kind: LabBlockKind;
  name: string;
  shortName: string;
  category: LabBlockCategory;
  description: string;
  formula: string;
  defaultWidth: number;
  defaultHeight: number;
  inputs: LabPortSchema[];
  outputs: LabPortSchema[];
  paramSchema: LabParamSchema[];
  defaultParams: Record<string, LabParamValue>;
}

export interface LabNode {
  id: string;
  kind: LabBlockKind;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  params: Record<string, LabParamValue>;
  customAudioSamples?: Float64Array;
  customAudioName?: string;
}

export interface LabWire {
  id: string;
  fromNodeId: string;
  fromPortId: string;
  toNodeId: string;
  toPortId: string;
}

export interface SignalSummaryStats {
  peakV: number;
  minV: number;
  maxV: number;
  peakToPeakV: number;
  rmsV: number;
  dcOffsetV: number;
  dominantFreqHz: number;
  dominantPhaseDeg: number;
  occupiedBandwidthHz: number;
  totalPowerW: number;
  signalTypeLabel: string;
  fs: number;
  sampleCount: number;
  snrEstimateDb?: number;
}

export interface LabComputedWire {
  wire: LabWire;
  signal: SignalData;
  stats: SignalSummaryStats;
  sourceNodeLabel: string;
  targetNodeLabel: string;
  sourcePortLabel: string;
  targetPortLabel: string;
  role: PortSignalRole;
}

export interface LabNodeResult {
  nodeId: string;
  outputs: Record<string, SignalData>;
  stats: Record<string, SignalSummaryStats>;
  primarySignal?: SignalData;
  primaryStats?: SignalSummaryStats;
  error?: string;
  warning?: string;
}

export interface LabDiagnostic {
  severity: 'error' | 'warning';
  nodeId?: string;
  message: string;
}

export interface LabSimulationResult {
  fs: number;
  sampleCount: number;
  executionOrder: string[];
  nodeResults: Record<string, LabNodeResult>;
  wireSignals: Record<string, LabComputedWire>;
  diagnostics: LabDiagnostic[];
  hasErrors: boolean;
}
