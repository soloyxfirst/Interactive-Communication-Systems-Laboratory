export type MessageWaveformType =
  | 'sine'
  | 'triangle'
  | 'square'
  | 'pulse'
  | 'multitone'
  | 'chirp'
  | 'audio-voice'
  | 'video-scan';

export type ModulationType =
  | 'AM'
  | 'DSB-SC'
  | 'DSB-LC'
  | 'SSB'
  | 'VSB'
  | 'FM'
  | 'PM'
  | 'ASK'
  | 'FSK'
  | 'BPSK'
  | 'DPSK'
  | 'QPSK'
  | 'PSK'
  | 'QAM';

export type ModulatorArchitecture =
  | 'am-standard'
  | 'am-square-law'
  | 'am-switching'
  | 'dsb-balanced'
  | 'dsb-ring'
  | 'dsb-nonlinear'
  | 'dsb-lc-standard'
  | 'ssb-filter'
  | 'ssb-hartley'
  | 'ssb-weaver'
  | 'vsb-shaping'
  | 'fm-direct'
  | 'fm-armstrong'
  | 'pm-direct'
  | 'pm-armstrong'
  | 'digital-ask'
  | 'digital-fsk'
  | 'digital-bpsk'
  | 'digital-dpsk'
  | 'digital-qpsk'
  | 'digital-psk'
  | 'digital-qam';

export type DemodulatorArchitecture =
  | 'am-envelope'
  | 'am-square-law'
  | 'am-synchronous'
  | 'dsb-coherent'
  | 'dsb-costas'
  | 'ssb-coherent'
  | 'vsb-coherent'
  | 'fm-slope'
  | 'fm-balanced-slope'
  | 'fm-foster-seeley'
  | 'fm-ratio'
  | 'fm-zero-crossing'
  | 'fm-pll'
  | 'pm-phase-detector'
  | 'pm-pll'
  | 'digital-coherent'
  | 'digital-ask-demod'
  | 'digital-fsk-demod'
  | 'digital-bpsk-demod'
  | 'digital-dpsk-demod'
  | 'digital-qpsk-demod'
  | 'digital-qam-demod';

export type NoiseType =
  | 'white'
  | 'pink'
  | 'brown'
  | 'blue'
  | 'impulse'
  | 'thermal';

export type ChannelMedium = 'wireless-fspl' | 'coax-rg59' | 'cat5e' | 'cat6' | 'fiber-smf';

export type PowerAmpClass = 'Class A' | 'Class B' | 'Class C';

export type DomainType = 'time' | 'frequency' | 'phasor' | 'waterfall';

export type WindowFunctionType = 'hann' | 'hamming' | 'blackman' | 'rectangular';

export type SystemBlockId =
  | 'info-source'
  | 'input-transducer'
  | 'input-processing'
  | 'transmitter'
  | 'modulator'
  | 'channel'
  | 'noise-generator'
  | 'demodulator'
  | 'receiver'
  | 'output-processing'
  | 'destination';

export interface SignalMetadata {
  id: string;
  label: string;
  equation: string;
  units: string;
  domainHint: 'baseband' | 'passband' | 'noise' | 'control' | 'digital';
  carrierFreqHz?: number;
  messageFreqHz?: number;
  bandwidthHz?: number;
  modulationIndex?: number;
  notes?: string;
}

export interface SignalData {
  samples: Float64Array;
  time: Float64Array;
  fs: number;
  metadata: SignalMetadata;
  /** Optional secondary overlay (e.g. envelope, original message, quadrature channel) */
  referenceSamples?: Float64Array;
  referenceLabel?: string;
  /** Optional I/Q samples for constellation/phasor display */
  iqConstellation?: Array<{ i: number; q: number; symbol?: string; idealI?: number; idealQ?: number }>;
  /** Explicit signal-domain classification */
  signalDomainType?:
    | 'continuous'
    | 'sampled'
    | 'quantized'
    | 'binary'
    | 'digital-waveform'
    | 'passband'
    | 'complex';
  /** Optional binary bit stream for binary/digital-waveform inspection */
  binaryBits?: number[];
  recoveredBits?: number[];
  lineCodeScheme?: string;
  /** Optional eye diagram traces spanning 2 symbol periods */
  eyeTraces?: Float64Array[];
  ber?: number;
  ser?: number;
  symbolRateBaud?: number;
  bitRateBps?: number;
  /** Optional sampling metrics */
  samplingInfo?: {
    sampleRateHz: number;
    samplePeriodSec: number;
    nyquistHz: number;
    isAliased: boolean;
    mode: string;
    sampledInstants?: number[];
  };
  /** Optional quantization metrics */
  quantizationInfo?: {
    bits: number;
    levels: number;
    stepSize: number;
    sqnrDb: number;
    theoreticalSqnrDb: number;
    noisePower: number;
    mode: string;
    errorSamples?: Float64Array;
  };
}

export interface SpectrumResult {
  frequencies: Float64Array;
  magnitudesLinear: Float64Array;
  magnitudesDb: Float64Array;
  phasesRad: Float64Array;
  psd: Float64Array;
  peakFreqHz: number;
  peakMagnitude: number;
  occupiedBandwidthHz: number;
  totalPower: number;
}

export interface STFTResult {
  times: Float64Array;
  frequencies: Float64Array;
  /** Row-major [timeIndex * numFreqBins + freqIndex] in linear magnitude */
  magnitudes: Float64Array;
  /** Row-major in dB */
  magnitudesDb: Float64Array;
  numTimeFrames: number;
  numFreqBins: number;
  timeResolutionSec: number;
  freqResolutionHz: number;
}

export interface PhasorComponent {
  frequencyHz: number;
  magnitude: number;
  phaseRad: number;
  phaseDeg: number;
  real: number;
  imag: number;
  label: string;
}

export interface PhasorAnalysis {
  applicability: 'single-tone' | 'multi-tone-carrier' | 'iq-constellation' | 'broadband-non-sinusoidal';
  explanation: string;
  components: PhasorComponent[];
  dominantFrequencyHz: number;
}

export interface LinkBudgetResult {
  fsplDb: number;
  cableLossDb: number;
  totalPathLossDb: number;
  receivedPowerDbm: number;
  thermalNoiseFloorDbm: number;
  linkMarginDb: number;
  isFeasible: boolean;
  snrDb: number;
  linearAttenuationAlpha: number;
}

export interface ToneConfig {
  amplitude: number; // V
  frequency: number; // Hz
  phaseDeg: number; // deg
}

export interface SimulationParams {
  // Input signal
  waveform: MessageWaveformType;
  messageAmplitude: number; // V
  messageFrequency: number; // Hz
  messagePhaseDeg: number; // deg
  multitoneTones: [ToneConfig, ToneConfig, ToneConfig];
  pulseDutyCycle: number; // 0.1 - 0.9
  preEmphasisEnabled: boolean;
  inputGain: number;

  // Sampling & DSP
  fs: number; // Hz
  sampleCount: number;

  // Carrier & Modulation
  modulationType: ModulationType;
  modulatorArch: ModulatorArchitecture;
  carrierAmplitude: number; // V
  carrierFrequency: number; // Hz
  carrierPhaseDeg: number; // deg
  amModIndex: number; // mu
  fmFreqDeviation: number; // delta f (Hz)
  pmPhaseSensitivity: number; // kp (rad/V)
  ssbSideband: 'USB' | 'LSB';
  bitRateBps: number;

  // Transmitter Power Amp
  powerAmpClass: PowerAmpClass;
  powerAmpGainDb: number;

  // Channel & Noise & Link Budget
  channelMedium: ChannelMedium;
  distanceKm: number;
  rfCarrierFreqMHz: number;
  txPowerDbm: number;
  txAntennaGainDbi: number;
  rxAntennaGainDbi: number;
  rxSensitivityDbm: number;
  cableLengthM: number;
  atmosphericLossDb: number;
  temperatureK: number;
  noiseType: NoiseType;
  snrDb: number;
  useLinkBudgetSnr: boolean;
  noiseEnabled: boolean;
  noiseSeed: number;
  multipathEnabled: boolean;
  multipathDelayMs: number;
  multipathGain: number;

  // Receiver & Demodulator
  demodulatorArch: DemodulatorArchitecture;
  matchTxModulation: boolean;
  rfGainDb: number;
  ifGainDb: number;
  ifFreqHz: number;
  noiseFigureDb: number;
  agcEnabled: boolean;
  lpfCutoffHz: number;
  rcTimeConstantMs: number;
  loPhaseErrorDeg: number;
  loFreqOffsetHz: number;
  pllLoopBandwidthHz: number;
  deEmphasisEnabled: boolean;
  superhetEnabled: boolean;

  // Custom uploaded media samples (optional)
  customAudioSamples?: Float64Array;
  customAudioLabel?: string;
  customVideoSamples?: Float64Array;
  customVideoLabel?: string;

  // Unified Communication System extensions (Part 1, 2, 3, 5)
  inputMode?: 'analog' | 'digital';
  txCategory?: 'analog' | 'digital';
  samplingEnabled?: boolean;
  samplingMode?: 'ideal' | 'natural' | 'flat-top' | 'sample-hold';
  samplingFreqHz?: number;
  quantizationEnabled?: boolean;
  quantizerBits?: number;
  quantizerMode?: 'uniform' | 'non-uniform' | 'mid-rise' | 'mid-tread';
  pcmEncodingEnabled?: boolean;
  /** Independent physical RF carrier frequency (Hz), supports MHz & GHz via equivalent baseband model */
  actualCarrierFreqHz?: number;
  /** Independent audio sampling rate (Hz), e.g., 44100 or 48000 */
  audioSampleRateHz?: number;
  /** Video frame rate (fps) kept distinct from audio Hz & RF carrier */
  videoFps?: number;
  /** Channel bandwidth limitation (Hz, optional) */
  channelBandwidthHz?: number;
  /** Optional real PCM bit stream passed from Input Sampling Window to Digital Transmitter */
  customDigitalBits?: number[];
  /** Bypass all channel noise, attenuation, bandwidth limiting, and multipath distortion */
  idealChannelEnabled?: boolean;
  /** Simplified, documented video channel impairment model driven by active channel SNR/parameters */
  videoImpairmentMode?: VideoImpairmentMode;
  /** Unified selectable propagation channel model (optional; falls back to channelMedium when omitted) */
  propagationModel?: import('./propagation').PropagationChannelModel;
  /** Optional ionospheric skywave parameters when propagationModel === 'ionospheric' */
  ionosphericParams?: Partial<import('./propagation').IonosphericParams>;
  /** Optional 2D multipath geometry parameters when propagationModel === 'multipath-2d' */
  multipath2DParams?: Partial<import('./propagation').Multipath2DParams>;
  /** Doppler spread (Hz) for statistical Rayleigh/Rician fading */
  rayleighDopplerHz?: number;
  /** Rician K-factor (dB) controlling LOS-to-scatter power ratio */
  ricianKFactorDb?: number;
  /** Interactive 2D Bird's-Eye & Side-View Wireless Propagation Environment state */
  wirelessEnv?: import('./wirelessEnvEngine').WirelessEnvConfig;
}

export type VideoImpairmentMode =
  | 'pixel-noise'
  | 'bit-errors'
  | 'packet-loss'
  | 'frame-degradation';

export interface SignalConnection {
  id: string;
  label: string;
  fromBlock: string;
  toBlock: string;
  signal: SignalData;
}

export interface SimulationMetrics {
  amModulationIndex: number;
  isOvermodulated: boolean;
  fmBeta: number;
  pmDeltaPhi: number;
  carsonBandwidthHz: number;
  theoreticalBandwidthHz: number;
  amPowerEfficiencyPct: number;
  preDetectionSnrDb: number;
  postDetectionSnrDb: number;
  reconstructionRmse: number;
  reconstructionCorrelation: number;
  costasPhaseErrorDeg: number;
  linkBudget: LinkBudgetResult;
}

export interface SimulationResult {
  params: SimulationParams;
  signals: Record<string, SignalData>;
  connections: SignalConnection[];
  metrics: SimulationMetrics;
}
