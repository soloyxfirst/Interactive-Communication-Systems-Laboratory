import type { SystemBlockId } from '../dsp/types';

export interface SystemBlockSpec {
  id: SystemBlockId;
  order: number;
  title: string;
  shortTitle: string;
  roleSummary: string;
  mathematicalModel: string;
  inputSignalId: string | null;
  outputSignalId: string;
  inputDescription: string;
  outputDescription: string;
  internalStages: string[];
  engineeringNotes: string;
}

export const SYSTEM_BLOCKS: SystemBlockSpec[] = [
  {
    id: 'info-source',
    order: 1,
    title: 'Information Source',
    shortTitle: 'Source',
    roleSummary:
      'Originates the physical message (speech, audio, telemetry, video, or digital bit stream) to be communicated across the channel.',
    mathematicalModel: 'm(t) ∈ ℝ (analog waveform)  or  {b_k} ∈ {0, 1} (discrete symbols)',
    inputSignalId: null,
    outputSignalId: 'm_raw',
    inputDescription: 'Physical phenomenon (acoustic pressure, video luminance, sensor data)',
    outputDescription: 'Raw baseband information signal m(t)',
    internalStages: ['Source Generator', 'Periodic / Aperiodic Waveform Synthesis', 'Message Bandlimiting'],
    engineeringNotes:
      'Baseband message signals typically occupy low frequencies (e.g., 20 Hz–20 kHz for audio) and cannot radiate efficiently via practical antennas without modulation.',
  },
  {
    id: 'input-transducer',
    order: 2,
    title: 'Input Transducer',
    shortTitle: 'Input Transducer',
    roleSummary:
      'Converts non-electrical information (sound waves, light intensity) into a calibrated electrical voltage waveform m(t).',
    mathematicalModel: 'm(t) = S_transducer · x_phys(t)  [V]',
    inputSignalId: 'm_raw',
    outputSignalId: 'm_raw',
    inputDescription: 'Physical information variation',
    outputDescription: 'Electrical baseband voltage m(t)',
    internalStages: ['Sensor / Microphone / Camera Element', 'Impedance Buffer', 'Calibration Scaling'],
    engineeringNotes:
      'As noted in the course reference (Fig. 22.1), the Information Source and Input Transducer are often grouped into the input stage feeding the signal processor.',
  },
  {
    id: 'input-processing',
    order: 3,
    title: 'Input Signal Processing',
    shortTitle: 'Input Proc.',
    roleSummary:
      'Conditions the baseband message via gain scaling, anti-aliasing low-pass filtering, and optional FM pre-emphasis boost.',
    mathematicalModel: 'm_p(t) = G_in · m(t)  |  H_pre(f) = 1 + j(f / f₁)',
    inputSignalId: 'm_raw',
    outputSignalId: 'm_processed',
    inputDescription: 'Raw electrical signal m(t)',
    outputDescription: 'Conditioned baseband signal m_p(t)',
    internalStages: ['Baseband Gain Stage', 'Anti-Aliasing Filter', 'Pre-Emphasis Network (FM)'],
    engineeringNotes:
      'Pre-emphasis intentionally boosts higher baseband frequencies before FM modulation so that post-demodulation de-emphasis suppresses high-frequency triangular noise.',
  },
  {
    id: 'modulator',
    order: 4,
    title: 'Modulator',
    shortTitle: 'Modulator',
    roleSummary:
      'Imprints the baseband message onto a high-frequency sinusoidal carrier using amplitude (AM/DSB-SC/SSB/VSB), frequency (FM), phase (PM), or digital I/Q modulation.',
    mathematicalModel:
      'AM: A_c[1 + μ m_n(t)]cos(ω_c t)  |  FM: A_c cos(ω_c t + β sin ω_m t)  |  PM: A_c cos(ω_c t + k_p m(t))',
    inputSignalId: 'm_processed',
    outputSignalId: 's_mod',
    inputDescription: 'Processed message m_p(t) & Local Carrier c(t)',
    outputDescription: 'Modulated passband signal s(t)',
    internalStages: ['Carrier Oscillator c(t)', 'Nonlinear / Product / Phase Modulator', 'Sideband / Bandpass Shaping Filter'],
    engineeringNotes:
      'Modulation translates the baseband spectrum up to ±f_c, enabling frequency-division multiplexing (FDM) and efficient antenna radiation.',
  },
  {
    id: 'transmitter',
    order: 5,
    title: 'Transmitter',
    shortTitle: 'Transmitter',
    roleSummary:
      'Filters spurious harmonics and boosts the modulated passband signal through a Class A, B, or C RF Power Amplifier to drive the antenna.',
    mathematicalModel: 's_TX(t) = G_PA · BPF{s_mod(t)}  [dBm / W]',
    inputSignalId: 's_mod',
    outputSignalId: 's_tx',
    inputDescription: 'Low-level modulated waveform s(t)',
    outputDescription: 'High-power RF signal s_TX(t)',
    internalStages: ['Band-Pass Harmonic Filter', 'RF Power Amplifier (Class A / B / C)', 'Antenna Coupling Network'],
    engineeringNotes:
      'Linear envelopes (AM, SSB, QAM) require linear Class A/AB amplification to avoid spectral regrowth, whereas constant-envelope FM/PM can exploit high-efficiency Class C stages.',
  },
  {
    id: 'channel',
    order: 6,
    title: 'Communication Channel',
    shortTitle: 'Channel',
    roleSummary:
      'Physical transmission medium (Free-Space Wireless, Coaxial RG-59, Cat5e/Cat6 UTP, or Optical Fiber) introducing path loss α, multipath delay, and additive noise.',
    mathematicalModel: 'r(t) = α · s_TX(t) + n(t),   FSPL(dB) = 20 log₁₀(4π R f / c)',
    inputSignalId: 's_tx',
    outputSignalId: 'r_received',
    inputDescription: 'Transmitted RF signal s_TX(t) & Channel Noise n(t)',
    outputDescription: 'Impaired received signal r(t)',
    internalStages: ['Spherical Spreading / Cable Loss α', 'Multipath Delay Echo (Optional)', 'Additive Noise Summing Node'],
    engineeringNotes:
      'Attenuation scales amplitude without distorting waveform shape, whereas multipath reflections and nonlinearities introduce waveform distortion.',
  },
  {
    id: 'noise-generator',
    order: 7,
    title: 'Noise Generator',
    shortTitle: 'Noise Source',
    roleSummary:
      'Models stochastic channel impairments including thermal AWGN (-174 dBm/Hz at 290 K), Pink (1/f), Brownian (1/f²), Blue (f), and impulse bursts.',
    mathematicalModel: 'P_N = k · T · B  [W],   n(t) ~ N(0, σ²)',
    inputSignalId: null,
    outputSignalId: 'n_channel',
    inputDescription: 'Physical temperature T (K), bandwidth B (Hz), and noise spectral profile',
    outputDescription: 'Additive disturbance n(t)',
    internalStages: ['Gaussian Amplitude PDF', 'Spectral Shaping Filter (White/Pink/Brown/Blue)', 'SNR Calibration'],
    engineeringNotes:
      'Thermal noise floor kTB sets the fundamental physical limit on receiver sensitivity. Colored noise models 1/f flicker or atmospheric disturbances.',
  },
  {
    id: 'receiver',
    order: 8,
    title: 'Receiver Front-End',
    shortTitle: 'Receiver',
    roleSummary:
      'Amplifies weak micro-watt signals with a Low-Noise Amplifier (LNA), stabilizes amplitude via Automatic Gain Control (AGC), and optionally converts RF to IF (Superheterodyne).',
    mathematicalModel: 'v_RF(t) = AGC{G_RF · r(t)},   f_IF = |f_LO - f_c|',
    inputSignalId: 'r_received',
    outputSignalId: 'rx_rf_amp',
    inputDescription: 'Weak, noisy received signal r(t)',
    outputDescription: 'Conditioned passband signal r_RF(t) (or IF stage)',
    internalStages: ['Low-Noise RF Amplifier (LNA)', 'Superheterodyne Mixer & Local Oscillator', 'Automatic Gain Control (AGC)'],
    engineeringNotes:
      'By Friis cascade noise figure formula, the first-stage LNA dominates overall receiver noise performance.',
  },
  {
    id: 'demodulator',
    order: 9,
    title: 'Demodulator',
    shortTitle: 'Demodulator',
    roleSummary:
      'Extracts the original baseband message m̂(t) from the modulated carrier using Envelope, Synchronous/Coherent, Costas Loop, Slope/Foster-Seeley/Ratio Discriminator, or PLL tracking.',
    mathematicalModel:
      'Envelope: RC{max(0, r)}  |  Coherent: LPF{2r(t)cos(ω_c t)}  |  PLL: V_d(t) ∝ f_i(t) - f_c',
    inputSignalId: 'rx_rf_amp',
    outputSignalId: 'm_recovered',
    inputDescription: 'Conditioned passband signal r_RF(t)',
    outputDescription: 'Recovered baseband signal m̂(t)',
    internalStages: ['Carrier / Phase / Envelope Extractor', 'Loop Filter / Discriminator', 'Baseband Low-Pass Filter'],
    engineeringNotes:
      'Coherent detectors require phase synchronization (achieved autonomously by a Costas Loop for DSB-SC); non-coherent envelope detectors avoid LO hardware at the cost of μ ≤ 1.',
  },
  {
    id: 'output-processing',
    order: 10,
    title: 'Output Signal Processing',
    shortTitle: 'Output Proc.',
    roleSummary:
      'Removes residual carrier harmonics, blocks DC bias, applies FM de-emphasis when enabled, and evaluates reconstruction fidelity against original m(t).',
    mathematicalModel: 'y(t) = LPF_out{m̂(t)},   H_de(f) = 1 / [1 + j(f / f₁)]',
    inputSignalId: 'm_recovered',
    outputSignalId: 'y_dest',
    inputDescription: 'Demodulator output m̂(t)',
    outputDescription: 'Cleaned baseband output y(t)',
    internalStages: ['DC Blocking Capacitor', 'Reconstruction Low-Pass Filter', 'De-Emphasis Network'],
    engineeringNotes:
      'Proper LPF cutoff selection removes 2f_c mixing products without attenuating high-frequency components of the desired message.',
  },
  {
    id: 'destination',
    order: 11,
    title: 'Destination',
    shortTitle: 'Destination',
    roleSummary:
      'Converts the recovered electrical signal y(t) back into human-usable sound, video, or telemetry while quantifying end-to-end SNR and RMSE.',
    mathematicalModel: 'RMSE = √(mean[(y(t) - m(t))²]),   SNR_out = 10 log₁₀(P_signal / P_error)',
    inputSignalId: 'y_dest',
    outputSignalId: 'y_dest',
    inputDescription: 'Cleaned electrical signal y(t)',
    outputDescription: 'Reconstructed audio / display / telemetry output',
    internalStages: ['Output Transducer / Audio Playback', 'Waveform Fidelity Comparator', 'End-to-End Link Assessment'],
    engineeringNotes:
      'Comparing y(t) directly beside original m(t) reveals phase lag, diagonal clipping, overmodulation distortion, or FM threshold collapse.',
  },
];
