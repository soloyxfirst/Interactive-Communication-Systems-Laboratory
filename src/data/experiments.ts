import type { LabBlockKind, LabNode, LabWire } from '../lab/types';

export type ExperimentCategory = 'analog' | 'digital' | 'signal-processing';

export interface ExperimentGivenParam {
  label: string;
  value: string;
}

export interface ExperimentTemplate {
  id: string;
  title: string;
  category: ExperimentCategory;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  // All 12 required educational fields
  objective: string;
  theory: string;
  problemStatement: string;
  givenParams: ExperimentGivenParam[];
  expectedBehavior: string;
  observationsToMake: string;
  requiredComponents: string[];
  recommendedBlockKinds: LabBlockKind[];
  constructionInstructions: string[];
  testingProcedure: string[];
  resultsGuide: string;
  conclusion: string;
  // Lab integration
  hints: string[];
  referenceKind: 'sine' | 'am' | 'dsb' | 'fm' | 'sampled' | 'quantized' | 'binary' | 'filtered';
  referenceFreqHz: number;
  referenceAmpV: number;
  /** Partial starter workspace (intentionally NOT the completed solution circuit!) */
  starterNodes: LabNode[];
  starterWires: LabWire[];
  isCustom?: boolean;
  updatedAt?: string;
}

export interface SavedExperimentWorkspace {
  experimentId: string;
  nodes: LabNode[];
  wires: LabWire[];
  notes: string;
  savedAt: string;
}

const CUSTOM_EXPERIMENTS_KEY = 'aau_comm_experiments_custom_v1';
const SAVED_WORKSPACES_KEY = 'aau_comm_exp_workspaces_v1';

function starterNode(
  id: string,
  kind: LabBlockKind,
  label: string,
  x: number,
  y: number,
  params: LabNode['params'] = {}
): LabNode {
  return {
    id,
    kind,
    label,
    x,
    y,
    width: 186,
    height: 112,
    rotation: 0,
    params,
  };
}

export const BUILTIN_EXPERIMENTS: ExperimentTemplate[] = [
  // ===================== ANALOG COMMUNICATION (9) =====================
  {
    id: 'ana-sine-analysis',
    title: 'Generate & Analyze a Sine Wave',
    category: 'analog',
    difficulty: 'Beginner',
    objective: 'Generate a pure sinusoidal signal and verify its amplitude, period, and single-tone FFT spectrum.',
    theory: 'A continuous sinusoid x(t) = A sin(2πft + φ) concentrates all AC signal power into a single frequency impulse at f Hz. Its RMS voltage is A / √2.',
    problemStatement: 'Configure a 1 kHz, 2.0 V peak sine wave source and measure both its time-domain waveform and frequency spectrum in the Laboratory.',
    givenParams: [
      { label: 'Amplitude (A)', value: '2.0 V' },
      { label: 'Frequency (f)', value: '1000 Hz' },
      { label: 'Phase (φ)', value: '0°' },
      { label: 'Sampling Rate (f_s)', value: '100 kHz' },
    ],
    expectedBehavior: 'The Time-Domain Output should display a clean sinusoid swinging between −2 V and +2 V with a 1.0 ms period. The Frequency-Domain Output should show one dominant spike at 1000 Hz.',
    observationsToMake: 'Record V_pk, V_rms, period T, and check whether changing phase shifts the FFT magnitude spectrum.',
    requiredComponents: ['Sine Wave Generator', 'Time-Domain Signal Output', 'Frequency-Domain Output'],
    recommendedBlockKinds: ['sine', 'time-output', 'freq-output'],
    constructionInstructions: [
      'Place a Sine Wave Generator (already started on the canvas).',
      'Add a Time-Domain Signal Output and a Frequency-Domain Output from the Measurement & Outputs library.',
      'Wire the generator output to both measurement blocks and inspect the wire.',
    ],
    testingProcedure: [
      'Verify amplitude = 2.0 V and frequency = 1000 Hz.',
      'Measure V_rms and confirm V_rms ≈ 1.414 V.',
      'Change frequency to 2000 Hz and note how the FFT peak shifts.',
    ],
    resultsGuide: 'Document measured V_pk, V_rms, dominant frequency, and percent error against theory.',
    conclusion: 'A pure sinusoid produces a single narrow spectral line whose magnitude depends on amplitude, not phase.',
    hints: ['Open the Block Library on the left and search for "Output".', 'Click any wire midpoint (+) to open the full dual-domain inspector.'],
    referenceKind: 'sine',
    referenceFreqHz: 1000,
    referenceAmpV: 2,
    starterNodes: [
      starterNode('src-1', 'sine', 'Message Sine Gen', 80, 140, { amplitude: 2, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'ana-am-modulator',
    title: 'Build an AM Modulator',
    category: 'analog',
    difficulty: 'Beginner',
    objective: 'Construct a conventional DSB-LC Amplitude Modulator and verify its carrier and sidebands.',
    theory: 'AM follows s(t) = A_c[1 + μ m_n(t)]cos(2πf_c t). In frequency, the spectrum contains the carrier at f_c plus USB (f_c + f_m) and LSB (f_c − f_m).',
    problemStatement: 'Modulate a 1 kHz baseband sine message onto a 15 kHz carrier with modulation index μ = 0.8 and inspect the modulated envelope and sidebands.',
    givenParams: [
      { label: 'Message Freq (f_m)', value: '1000 Hz' },
      { label: 'Carrier Freq (f_c)', value: '15000 Hz' },
      { label: 'Modulation Index (μ)', value: '0.8' },
      { label: 'Carrier Amplitude (A_c)', value: '1.0 V' },
    ],
    expectedBehavior: 'The envelope varies smoothly between 0.2 V and 1.8 V without phase reversal. FFT displays peaks at 14 kHz, 15 kHz, and 16 kHz.',
    observationsToMake: 'Measure V_max and V_min of the modulated wave and compute μ = (V_max − V_min)/(V_max + V_min).',
    requiredComponents: ['Sine Wave Generator', 'AM Modulator', 'Time-Domain Signal Output', 'Frequency-Domain Output'],
    recommendedBlockKinds: ['sine', 'am-mod', 'time-output', 'freq-output'],
    constructionInstructions: [
      'Connect the 1 kHz Sine Wave Generator to the "msg" input of an AM Modulator.',
      'Set AM Modulator μ = 0.8 and f_c = 15 kHz.',
      'Attach Time-Domain and Frequency-Domain Output blocks to observe s_AM(t) and its spectrum.',
    ],
    testingProcedure: [
      'Measure carrier peak at 15 kHz and sidebands at 14 kHz and 16 kHz.',
      'Compute total transmission bandwidth B = 2f_m.',
      'Compare measured sideband spacing against expected 1000 Hz offset.',
    ],
    resultsGuide: 'Tabulate V_max, V_min, calculated μ, and the three observed spectral frequencies.',
    conclusion: 'Conventional AM shifts the baseband spectrum to ±f_c while preserving the envelope for simple diode detection.',
    hints: ['The AM Modulator has an internal carrier oscillator so you only need to wire the "msg" port.'],
    referenceKind: 'am',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('msg-1', 'sine', 'Message m(t)', 60, 140, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'ana-am-envelope-detector',
    title: 'Build an AM Envelope Detector',
    category: 'analog',
    difficulty: 'Intermediate',
    objective: 'Build an AM transmitter and recover the original message using a diode-RC envelope detector.',
    theory: 'An envelope detector rectifies s_AM(t) and charges/discharges a capacitor with time constant τ = RC. For clean tracking, 1/f_c ≪ RC ≪ 1/f_m.',
    problemStatement: 'Design an AM modulator feeding an Envelope Detector to recover a 1 kHz tone cleanly without diagonal clipping.',
    givenParams: [
      { label: 'Message Freq (f_m)', value: '1000 Hz' },
      { label: 'Carrier Freq (f_c)', value: '15000 Hz' },
      { label: 'Mod Index (μ)', value: '0.7' },
      { label: 'Target τ = RC', value: '0.15 ms (test 0.05–1.5 ms)' },
    ],
    expectedBehavior: 'With τ ≈ 0.15 ms, the recovered signal closely matches the 1 kHz sine wave. Too large τ causes diagonal clipping; too small τ leaves carrier ripple.',
    observationsToMake: 'Compare the original message wire against the reconstructed Envelope Detector output across three τ values.',
    requiredComponents: ['Sine Wave Generator', 'AM Modulator', 'Envelope Detector', 'Reconstructed Signal Output'],
    recommendedBlockKinds: ['sine', 'am-mod', 'envelope-detector', 'reconstructed-output', 'time-output'],
    constructionInstructions: [
      'Wire the Sine Generator into an AM Modulator (μ = 0.7, f_c = 15 kHz).',
      'Add an Envelope Detector after the AM Modulator.',
      'Connect a Reconstructed Signal Output to compare recovered m̂(t) with original m(t).',
    ],
    testingProcedure: [
      'Test τ = 0.05 ms and record carrier ripple.',
      'Test τ = 0.15 ms and record correlation/MSE.',
      'Test τ = 1.2 ms and observe diagonal clipping distortion.',
    ],
    resultsGuide: 'List τ values tested alongside observed waveform shape and distortion notes.',
    conclusion: 'Selecting RC correctly balances carrier ripple suppression against fast envelope tracking.',
    hints: ['Try the Envelope Detector block under "Analog Demodulation" in the library.'],
    referenceKind: 'sine',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('msg-1', 'sine', 'Message m(t)', 50, 140, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
      starterNode('am-1', 'am-mod', 'AM Modulator', 300, 140, { modIndex: 0.7, carrierAmplitude: 1, carrierFrequency: 15000, requireExternalCarrier: false }),
    ],
    starterWires: [],
  },
  {
    id: 'ana-dsb-sc',
    title: 'DSB-SC Modulator',
    category: 'analog',
    difficulty: 'Intermediate',
    objective: 'Build a Double-Sideband Suppressed-Carrier modulator and confirm carrier suppression in the spectrum.',
    theory: 's_DSB(t) = A_c m(t) cos(2πf_c t) eliminates the wasted carrier power, yielding 100% power efficiency in the sidebands at f_c ± f_m.',
    problemStatement: 'Connect a 1 kHz message to a DSB-SC Modulator and verify that no spectral impulse remains at the 15 kHz carrier frequency.',
    givenParams: [
      { label: 'Message Freq (f_m)', value: '1000 Hz' },
      { label: 'Carrier Freq (f_c)', value: '15000 Hz' },
      { label: 'Carrier Amplitude', value: '1.0 V' },
    ],
    expectedBehavior: 'Phase reversals appear at every zero-crossing of m(t). Spectrum shows only two sidebands at 14 kHz and 16 kHz with suppressed carrier at 15 kHz.',
    observationsToMake: 'Compare carrier amplitude at 15 kHz between AM and DSB-SC.',
    requiredComponents: ['Sine Wave Generator', 'DSB-SC Modulator', 'Frequency-Domain Output', 'Time-Domain Signal Output'],
    recommendedBlockKinds: ['sine', 'dsb-sc-mod', 'time-output', 'freq-output'],
    constructionInstructions: [
      'Add a DSB-SC Modulator and wire the 1 kHz Sine Generator to its "msg" port.',
      'Connect both Time-Domain and Frequency-Domain Output blocks.',
    ],
    testingProcedure: [
      'Inspect zero-crossings on the Time-Domain Output for 180° phase flips.',
      'Verify sideband frequencies are 14 kHz and 16 kHz.',
    ],
    resultsGuide: 'Document sideband peaks and carrier suppression level.',
    conclusion: 'DSB-SC saves carrier transmission power at the cost of requiring coherent carrier recovery at the receiver.',
    hints: ['Add a DSB-SC Modulator from "Analog Modulation".'],
    referenceKind: 'dsb',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('msg-1', 'sine', 'Message m(t)', 60, 140, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'ana-coherent-demod',
    title: 'Coherent Demodulator & Phase Error',
    category: 'analog',
    difficulty: 'Intermediate',
    objective: 'Recover a DSB-SC signal using a synchronous local oscillator and study LO phase error cos(Δφ).',
    theory: 'Multiplying s_DSB(t) by 2cos(2πf_c t + Δφ) and low-pass filtering yields m(t)·cos(Δφ). At Δφ = 90°, recovered output vanishes completely (quadrature null).',
    problemStatement: 'Wire a DSB-SC Modulator into a Coherent Detector and sweep phase error Δφ from 0° to 90°.',
    givenParams: [
      { label: 'Message Freq (f_m)', value: '1000 Hz' },
      { label: 'Carrier Freq (f_c)', value: '15000 Hz' },
      { label: 'LPF Cutoff', value: '2500 Hz' },
    ],
    expectedBehavior: 'Maximum recovered amplitude occurs at Δφ = 0°; amplitude falls proportionally to cos(Δφ) and nulls near 90°.',
    observationsToMake: 'Record recovered V_pk at Δφ = 0°, 45°, 60°, and 90°.',
    requiredComponents: ['Sine Wave Generator', 'DSB-SC Modulator', 'Coherent Detector', 'Reconstructed Signal Output'],
    recommendedBlockKinds: ['sine', 'dsb-sc-mod', 'coherent-detector', 'reconstructed-output'],
    constructionInstructions: [
      'Connect the Sine Generator to the DSB-SC Modulator.',
      'Feed the DSB-SC output into a Coherent Detector matched to f_c = 15 kHz.',
      'Attach a Reconstructed Signal Output to measure recovered amplitude.',
    ],
    testingProcedure: [
      'Set phaseErrorDeg = 0 and note V_pk.',
      'Set phaseErrorDeg = 60 and confirm amplitude halves (~0.5×).',
      'Set phaseErrorDeg = 90 and confirm quadrature null.',
    ],
    resultsGuide: 'Plot or tabulate measured V_pk vs cos(Δφ).',
    conclusion: 'Coherent detection requires tight carrier phase synchronization to prevent signal fading.',
    hints: ['Adjust "Phase Error (Δφ)" inside the Coherent Detector block inspector.'],
    referenceKind: 'sine',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('msg-1', 'sine', 'Message m(t)', 60, 140, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
      starterNode('dsb-1', 'dsb-sc-mod', 'DSB-SC Mod', 300, 140, { carrierAmplitude: 1, carrierFrequency: 15000 }),
    ],
    starterWires: [],
  },
  {
    id: 'ana-fm-mod-demod',
    title: 'FM Modulation & Demodulation',
    category: 'analog',
    difficulty: 'Intermediate',
    objective: 'Build a complete FM transmit-receive link and observe constant-envelope frequency variation.',
    theory: 'FM encodes m(t) in instantaneous frequency: f_i(t) = f_c + k_f m(t). Carson’s Rule estimates bandwidth as B_T ≈ 2(Δf + f_m).',
    problemStatement: 'Construct an FM Modulator connected to an FM Demodulator and verify clean recovery of a 1 kHz sine wave.',
    givenParams: [
      { label: 'Message Freq (f_m)', value: '1000 Hz' },
      { label: 'Carrier Freq (f_c)', value: '15000 Hz' },
      { label: 'Sensitivity (k_f)', value: '3000 Hz/V' },
    ],
    expectedBehavior: 'The FM wave has constant envelope amplitude while cycles compress and stretch. After the FM Demodulator, the 1 kHz tone is faithfully restored.',
    observationsToMake: 'Compare FM constant-envelope waveform with AM and verify occupied bandwidth against Carson’s rule.',
    requiredComponents: ['Sine Wave Generator', 'FM Modulator', 'FM Demodulator', 'Frequency-Domain Output', 'Reconstructed Signal Output'],
    recommendedBlockKinds: ['sine', 'fm-mod', 'fm-demod', 'freq-output', 'reconstructed-output'],
    constructionInstructions: [
      'Wire the Sine Generator into an FM Modulator (k_f = 3000 Hz/V).',
      'Wire the FM Modulator into an FM Demodulator (matched k_f = 3000 Hz/V).',
      'Probe both the modulated spectrum and demodulated output.',
    ],
    testingProcedure: [
      'Measure modulated wave V_pk to confirm constant envelope.',
      'Estimate sideband spread and compare with 2(Δf + f_m) = 8 kHz.',
    ],
    resultsGuide: 'Record measured bandwidth, demodulated correlation, and effect of doubling k_f.',
    conclusion: 'FM trades increased transmission bandwidth for constant envelope and superior noise immunity.',
    hints: ['Ensure FM Demodulator k_f matches FM Modulator k_f for accurate amplitude scaling.'],
    referenceKind: 'sine',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('msg-1', 'sine', 'Message m(t)', 60, 140, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'ana-mod-index',
    title: 'Modulation Index Investigation',
    category: 'analog',
    difficulty: 'Beginner',
    objective: 'Investigate undermodulation (μ < 1), critical modulation (μ = 1), and overmodulation (μ > 1) in AM.',
    theory: 'Power efficiency η = μ²/(2 + μ²). When μ > 1, the envelope crosses zero causing phase reversal and severe distortion in envelope detectors.',
    problemStatement: 'Test μ = 0.5, 1.0, and 1.4 in an AM modulator followed by an Envelope Detector and identify distortion onset.',
    givenParams: [
      { label: 'Message Freq (f_m)', value: '1000 Hz' },
      { label: 'Test μ Values', value: '0.5, 1.0, 1.4' },
    ],
    expectedBehavior: 'Clean sinusoidal recovery for μ ≤ 1.0; pinched valleys and harmonic distortion when μ = 1.4.',
    observationsToMake: 'Watch the FFT of the demodulated output for unwanted harmonics at 2 kHz and 3 kHz when μ > 1.',
    requiredComponents: ['Sine Wave Generator', 'AM Modulator', 'Envelope Detector', 'Frequency-Domain Output'],
    recommendedBlockKinds: ['sine', 'am-mod', 'envelope-detector', 'freq-output', 'time-output'],
    constructionInstructions: [
      'Chain Sine Gen → AM Modulator → Envelope Detector.',
      'Attach Time-Domain and Frequency-Domain Outputs after the detector.',
    ],
    testingProcedure: [
      'Run at μ = 0.5, 1.0, and 1.4.',
      'Record envelope V_min and demodulated harmonics at each setting.',
    ],
    resultsGuide: 'Document observed overmodulation warning and harmonic distortion growth.',
    conclusion: 'Envelope detection requires μ ≤ 1 to avoid irreversible envelope clipping.',
    hints: ['Watch for the amber overmodulation warning badge on the AM Modulator block.'],
    referenceKind: 'am',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('msg-1', 'sine', 'Message m(t)', 50, 140, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
      starterNode('am-1', 'am-mod', 'AM Modulator', 290, 140, { modIndex: 0.5, carrierAmplitude: 1, carrierFrequency: 15000 }),
    ],
    starterWires: [],
  },
  {
    id: 'ana-channel-noise',
    title: 'Effect of Channel Noise on Signal Quality',
    category: 'analog',
    difficulty: 'Intermediate',
    objective: 'Observe how Additive White Gaussian Noise (AWGN) degrades both passband and recovered baseband signals.',
    theory: 'SNR = P_signal / P_noise. Lowering SNR injects larger random voltage variance σ = √(P_sig / 10^(SNR/10)), raising the broadband FFT noise floor.',
    problemStatement: 'Insert an AWGN Channel between an AM Modulator and Envelope Detector and compare 30 dB, 10 dB, and 2 dB SNR.',
    givenParams: [
      { label: 'SNR Test Points', value: '30 dB, 10 dB, 2 dB' },
      { label: 'Message Freq', value: '1000 Hz' },
    ],
    expectedBehavior: 'Signal stays crisp at 30 dB SNR; noise floor rises clearly at 10 dB and heavily corrupts the waveform at 2 dB.',
    observationsToMake: 'Compare RMSE and FFT noise floor height with Noise Enabled ON vs OFF.',
    requiredComponents: ['Sine Wave Generator', 'AM Modulator', 'AWGN Channel', 'Envelope Detector', 'Frequency-Domain Output'],
    recommendedBlockKinds: ['sine', 'am-mod', 'awgn-channel', 'envelope-detector', 'freq-output', 'time-output'],
    constructionInstructions: [
      'Place an AWGN Channel between the AM Modulator and Envelope Detector.',
      'Connect Time and Frequency outputs after the channel and after the detector.',
    ],
    testingProcedure: [
      'Set AWGN SNR = 30 dB and record noise floor.',
      'Drop SNR to 2 dB and toggle "Enable Noise" off/on to observe the difference.',
    ],
    resultsGuide: 'Record measured RMS voltage, noise floor dB, and recovered clarity across SNRs.',
    conclusion: 'AWGN distributes energy uniformly across frequency and limits minimum usable receiver SNR.',
    hints: ['Toggle "Enable Noise" on the AWGN Channel block to compare ideal vs noisy operation.'],
    referenceKind: 'sine',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('msg-1', 'sine', 'Message m(t)', 40, 140, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
      starterNode('ch-1', 'awgn-channel', 'AWGN Channel', 520, 140, { noiseEnabled: true, snrDb: 12, noisePowerGain: 1, seed: 42 }),
    ],
    starterWires: [],
  },
  {
    id: 'ana-am-vs-fm',
    title: 'Compare AM vs. FM Under Noise',
    category: 'analog',
    difficulty: 'Advanced',
    objective: 'Build parallel AM and FM links sharing the same noisy channel SNR and compare recovered quality.',
    theory: 'Wideband FM achieves processing gain over AM because additive amplitude noise does not alter frequency crossings strongly above threshold.',
    problemStatement: 'Construct two branches driven by the same 1 kHz sine wave: one AM + Envelope Detector and one FM + FM Demodulator, both at 10 dB AWGN SNR.',
    givenParams: [
      { label: 'Common Message', value: '1 kHz Sine (1 V)' },
      { label: 'Common Channel SNR', value: '10 dB AWGN' },
      { label: 'FM k_f', value: '4000 Hz/V' },
    ],
    expectedBehavior: 'At moderate SNR, the FM recovered wave exhibits cleaner amplitude stability than AM.',
    observationsToMake: 'Compare peak noise spikes and correlation with the original 1 kHz message on both outputs.',
    requiredComponents: ['Sine Wave Generator', 'AM Modulator', 'FM Modulator', 'AWGN Channel', 'Envelope Detector', 'FM Demodulator'],
    recommendedBlockKinds: ['sine', 'am-mod', 'fm-mod', 'awgn-channel', 'envelope-detector', 'fm-demod', 'reconstructed-output'],
    constructionInstructions: [
      'Wire the single Sine Generator into both an AM Modulator and an FM Modulator.',
      'Route each through its own AWGN Channel set to 10 dB SNR.',
      'Demodulate both branches and attach Reconstructed Signal Outputs.',
    ],
    testingProcedure: [
      'Compare recovered SNR/MSE at 20 dB, 10 dB, and 0 dB.',
      'Identify the FM threshold region where FM degrades rapidly.',
    ],
    resultsGuide: 'Summarize bandwidth vs. noise-immunity trade-offs between AM and FM.',
    conclusion: 'FM outperforms AM in noise immunity above threshold at the cost of wider spectrum occupancy.',
    hints: ['One output port can connect to multiple downstream input ports!'],
    referenceKind: 'sine',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('msg-1', 'sine', 'Shared Message', 40, 200, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },

  // ===================== DIGITAL COMMUNICATION (10) =====================
  {
    id: 'dig-sampling',
    title: 'Sampling System Construction',
    category: 'digital',
    difficulty: 'Beginner',
    objective: 'Build a periodic sampler and inspect discrete-time sample instants relative to the continuous input.',
    theory: 'Sampling converts x(t) to x_s(t) = x(nT_s) with period T_s = 1/f_s. The Nyquist criterion requires f_s > 2f_max to prevent spectral overlap.',
    problemStatement: 'Sample a 1 kHz sine wave at 8 kHz using a Sample & Hold or Ideal Sampler and inspect the sampled output.',
    givenParams: [
      { label: 'Input Signal', value: '1 kHz Sine (1.5 V)' },
      { label: 'Sample Rate (f_s)', value: '8000 Hz' },
      { label: 'Nyquist Rate', value: '2000 Hz' },
    ],
    expectedBehavior: 'Eight distinct samples occur per sine cycle with zero aliasing warning.',
    observationsToMake: 'Switch between Ideal, Natural, Flat-Top, and Sample & Hold modes and compare their spectra.',
    requiredComponents: ['Sine Wave Generator', 'Sample & Hold', 'Sampled Signal Output', 'Frequency-Domain Output'],
    recommendedBlockKinds: ['sine', 'sample-hold', 'ideal-sampler', 'sampled-output', 'freq-output'],
    constructionInstructions: [
      'Wire the Sine Generator into a Sample & Hold or Ideal Sampler.',
      'Connect a Sampled Signal Output to visualize sample instants.',
    ],
    testingProcedure: [
      'Verify Nyquist Satisfied badge appears at f_s = 8000 Hz.',
      'Reduce f_s to 1500 Hz and record the aliasing warning.',
    ],
    resultsGuide: 'Document sample period T_s and spectral replicas seen at f_s ± f_m.',
    conclusion: 'Sampling above twice the highest signal frequency preserves complete waveform information.',
    hints: ['Check the "Sampling & Digital Conversion" category in the block library.'],
    referenceKind: 'sampled',
    referenceFreqHz: 1000,
    referenceAmpV: 1.5,
    starterNodes: [
      starterNode('src-1', 'sine', 'Analog Input', 60, 140, { amplitude: 1.5, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'dig-quantizer',
    title: 'Quantizer & SQNR Exploration',
    category: 'digital',
    difficulty: 'Beginner',
    objective: 'Quantize a sampled waveform and verify the 6 dB-per-bit SQNR rule.',
    theory: 'An n-bit uniform quantizer divides range into L = 2^n levels of step Δ = (V_max − V_min)/L. For a full-scale sine, SQNR ≈ 6.02n + 1.76 dB.',
    problemStatement: 'Connect a Sine Generator to a Uniform Quantizer and measure SQNR for n = 2, 3, 4, and 6 bits.',
    givenParams: [
      { label: 'Input Amplitude', value: '1.8 V' },
      { label: 'Bit Depth (n)', value: '2, 3, 4, 6 bits' },
    ],
    expectedBehavior: 'Quantization staircase becomes visibly smoother as bits increase, and SQNR rises by ~6 dB per added bit.',
    observationsToMake: 'Record L, Δ, measured SQNR, and quantization error waveform e(t) = x(t) − x_q(t).',
    requiredComponents: ['Sine Wave Generator', 'Uniform Quantizer', 'Quantized Signal Output'],
    recommendedBlockKinds: ['sine', 'uniform-quantizer', 'quantized-output'],
    constructionInstructions: [
      'Wire the Sine Generator into a Uniform Quantizer.',
      'Connect a Quantized Signal Output to inspect staircase levels and SQNR.',
    ],
    testingProcedure: [
      'Step bit depth from 2 to 6 bits and record SQNR each time.',
      'Compare measured SQNR against 6.02n + 1.76 dB.',
    ],
    resultsGuide: 'Create a small table of n, L, Δ, measured SQNR, and theoretical SQNR.',
    conclusion: 'Each extra quantization bit halves step size and adds approximately 6 dB of signal-to-quantization-noise ratio.',
    hints: ['Click the wire out of the Quantizer to view the quantization error plot e(t).'],
    referenceKind: 'quantized',
    referenceFreqHz: 1000,
    referenceAmpV: 1.8,
    starterNodes: [
      starterNode('src-1', 'sine', 'Analog Input', 60, 140, { amplitude: 1.8, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'dig-pcm-encoder',
    title: 'PCM Encoder & Decoder Chain',
    category: 'digital',
    difficulty: 'Intermediate',
    objective: 'Convert an analog signal into a binary PCM stream and decode it back to quantized amplitudes.',
    theory: 'PCM combines sampling, quantization, and binary encoding. Required bit rate is R_b = n · f_s bits/sec.',
    problemStatement: 'Wire Sine → Sampler → Quantizer → PCM Encoder → PCM Decoder and inspect both the binary bits and decoded output.',
    givenParams: [
      { label: 'Quantizer Bits (n)', value: '3 bits (L = 8)' },
      { label: 'Sample Rate (f_s)', value: '8000 Hz' },
    ],
    expectedBehavior: 'Binary Output displays valid 3-bit code words; PCM Decoder recovers the stepped waveform.',
    observationsToMake: 'Compare original analog wave vs. decoded PCM wave and calculate total bit rate.',
    requiredComponents: ['Sine Wave Generator', 'Sample & Hold', 'Uniform Quantizer', 'PCM Encoder', 'PCM Decoder', 'Digital Binary Output'],
    recommendedBlockKinds: ['sine', 'sample-hold', 'uniform-quantizer', 'pcm-encoder', 'pcm-decoder', 'binary-output', 'quantized-output'],
    constructionInstructions: [
      'Chain Sine → Sample & Hold → Uniform Quantizer → PCM Encoder.',
      'Attach a Digital Binary Output to inspect encoded bits.',
      'Add a PCM Decoder to recover amplitude steps.',
    ],
    testingProcedure: [
      'Verify each code word has length n bits.',
      'Increase n from 3 to 5 bits and confirm improved reconstruction.',
    ],
    resultsGuide: 'Document bit rate R_b, example binary code words, and reconstruction fidelity.',
    conclusion: 'PCM bridges analog sensing with noise-robust digital transmission systems.',
    hints: ['Both PCM Encoder and PCM Decoder are under "Sampling & Digital Conversion".'],
    referenceKind: 'binary',
    referenceFreqHz: 1000,
    referenceAmpV: 1.5,
    starterNodes: [
      starterNode('src-1', 'sine', 'Analog Input', 40, 140, { amplitude: 1.5, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'dig-line-coding',
    title: 'NRZ & Manchester Line Coding',
    category: 'digital',
    difficulty: 'Beginner',
    objective: 'Compare baseband DC component and clock transitions between NRZ and Manchester line codes.',
    theory: 'Manchester encoding embeds a mid-bit transition for every symbol, guaranteeing zero DC bias and easy clock recovery at the expense of double bandwidth.',
    problemStatement: 'Encode the binary sequence 1011001010 using both Unipolar NRZ and Manchester line encoders and inspect time & spectrum outputs.',
    givenParams: [
      { label: 'Bit Sequence', value: '1011001010' },
      { label: 'Amplitude', value: '1.0 V' },
    ],
    expectedBehavior: 'Manchester shows mid-bit transitions and minimal DC energy at f = 0; Unipolar NRZ shows a large DC spike.',
    observationsToMake: 'Compare DC component and spectral bandwidth between schemes.',
    requiredComponents: ['Binary Sequence Source', 'Line Encoder', 'Digital Binary Output', 'Frequency-Domain Output'],
    recommendedBlockKinds: ['binary-source', 'line-encoder', 'binary-output', 'freq-output'],
    constructionInstructions: [
      'Wire the Binary Source into a Line Encoder.',
      'Attach Time, Binary, and Frequency Outputs.',
      'Switch scheme between Unipolar NRZ, Polar NRZ, and Manchester.',
    ],
    testingProcedure: [
      'Measure DC voltage on each scheme.',
      'Verify long strings of zeros still toggle in Manchester coding.',
    ],
    resultsGuide: 'Contrast clock-recovery capability, DC bias, and bandwidth efficiency.',
    conclusion: 'Manchester eliminates DC wander and eases synchronization while doubling baseband bandwidth.',
    hints: ['Test "00001111" to dramatically see mid-bit clock transitions.'],
    referenceKind: 'binary',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('bin-1', 'binary-source', 'Binary Data', 60, 140, { bitSequence: '1011001010', amplitude: 1 }),
    ],
    starterWires: [],
  },
  {
    id: 'dig-ask',
    title: 'ASK Modulation & Demodulation',
    category: 'digital',
    difficulty: 'Intermediate',
    objective: 'Modulate binary bits onto carrier amplitude (OOK/ASK) and recover bits via coherent detection.',
    theory: 'In ASK, logic 1 transmits A_c cos(2πf_c t) and logic 0 transmits 0 V. Coherent detection multiplies by carrier, LPFs, and slices at threshold A_c/2.',
    problemStatement: 'Connect Binary Source → ASK Modulator → ASK Demodulator and confirm 0% BER without channel noise.',
    givenParams: [
      { label: 'Bit Pattern', value: '101010110' },
      { label: 'Carrier Freq', value: '8000 Hz' },
    ],
    expectedBehavior: 'ASK waveform toggles carrier on/off per bit; demodulator recovers exact transmitted bit stream.',
    observationsToMake: 'Inspect the Eye Diagram and recovered binary bits.',
    requiredComponents: ['Binary Sequence Source', 'ASK Modulator', 'ASK Demodulator', 'Digital Binary Output', 'Eye Diagram Output'],
    recommendedBlockKinds: ['binary-source', 'ask-mod', 'ask-demod', 'binary-output', 'eye-output'],
    constructionInstructions: [
      'Chain Binary Source → ASK Modulator → ASK Demodulator.',
      'Attach Digital Binary Output and Eye Diagram Output to the demodulator.',
    ],
    testingProcedure: [
      'Confirm BER = 0.00% without noise.',
      'Insert an AWGN Channel at 8 dB and note bit errors.',
    ],
    resultsGuide: 'Document transmitted vs. recovered bits and threshold sensitivity.',
    conclusion: 'ASK is simple to implement but sensitive to amplitude noise and fading.',
    hints: ['Find ASK blocks in "Digital Modulators" and "Digital Demodulators".'],
    referenceKind: 'binary',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('bin-1', 'binary-source', 'Binary Source', 50, 140, { bitSequence: '101010110', amplitude: 1 }),
    ],
    starterWires: [],
  },
  {
    id: 'dig-fsk',
    title: 'FSK Modulation & Demodulation',
    category: 'digital',
    difficulty: 'Intermediate',
    objective: 'Transmit binary data by switching between two orthogonal carrier frequencies (f_0 and f_1).',
    theory: 'BFSK maps logic 0 → f_c0 (space) and logic 1 → f_c1 (mark). Dual-branch coherent detection compares correlation with each tone.',
    problemStatement: 'Construct a complete BFSK link using space = 4 kHz and mark = 10 kHz and verify its two-peak spectrum.',
    givenParams: [
      { label: 'Space Freq (f_c0)', value: '4000 Hz' },
      { label: 'Mark Freq (f_c1)', value: '10000 Hz' },
    ],
    expectedBehavior: 'Constant-envelope passband waveform with two distinct spectral lobes at 4 kHz and 10 kHz.',
    observationsToMake: 'Observe the constant envelope and verify exact bit recovery at the demodulator.',
    requiredComponents: ['Binary Sequence Source', 'FSK Modulator', 'FSK Demodulator', 'Frequency-Domain Output', 'Digital Binary Output'],
    recommendedBlockKinds: ['binary-source', 'fsk-mod', 'fsk-demod', 'freq-output', 'binary-output'],
    constructionInstructions: [
      'Chain Binary Source → FSK Modulator → FSK Demodulator.',
      'Attach Frequency-Domain Output to the modulator output and Binary Output to the demodulator.',
    ],
    testingProcedure: [
      'Verify two spectral peaks match 4 kHz and 10 kHz.',
      'Confirm BER = 0% without noise.',
    ],
    resultsGuide: 'Record both tone frequencies, occupied bandwidth, and BER.',
    conclusion: 'FSK offers constant envelope and better amplitude-noise tolerance than ASK using wider bandwidth.',
    hints: ['Keep space and mark frequencies matching between FSK Mod and FSK Demod.'],
    referenceKind: 'binary',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('bin-1', 'binary-source', 'Binary Source', 50, 140, { bitSequence: '10110010', amplitude: 1 }),
    ],
    starterWires: [],
  },
  {
    id: 'dig-bpsk',
    title: 'BPSK System Construction',
    category: 'digital',
    difficulty: 'Intermediate',
    objective: 'Build a Binary Phase-Shift Keying link and inspect its antipodal constellation and eye diagram.',
    theory: 'BPSK maps 0 → +A_c cos(ω_c t) and 1 → −A_c cos(ω_c t), achieving maximum Euclidean separation per bit energy.',
    problemStatement: 'Wire Binary Source → BPSK Modulator → AWGN Channel → BPSK Demodulator and observe the I/Q constellation.',
    givenParams: [
      { label: 'Carrier Freq', value: '8000 Hz' },
      { label: 'Bit Pattern', value: '10110100' },
    ],
    expectedBehavior: 'Constellation shows two points on the real axis (+1, 0) and (−1, 0) that scatter into clusters under noise.',
    observationsToMake: 'Observe how the eye opening closes as SNR drops from 25 dB to 4 dB.',
    requiredComponents: ['Binary Sequence Source', 'BPSK Modulator', 'AWGN Channel', 'BPSK Demodulator', 'Constellation Diagram Output', 'Eye Diagram Output'],
    recommendedBlockKinds: ['binary-source', 'bpsk-mod', 'awgn-channel', 'bpsk-demod', 'constellation-output', 'eye-output'],
    constructionInstructions: [
      'Chain Binary Source → BPSK Modulator → AWGN Channel → BPSK Demodulator.',
      'Connect Constellation Diagram Output and Eye Diagram Output to the demodulator.',
    ],
    testingProcedure: [
      'Check constellation clustering at 25 dB vs 6 dB SNR.',
      'Verify recovered bits match transmitted sequence.',
    ],
    resultsGuide: 'Record cluster spread, eye height, and BER at each SNR.',
    conclusion: 'Antipodal BPSK delivers superior power efficiency among binary modulation schemes.',
    hints: ['Attach Constellation Output to any modulator or demodulator output port.'],
    referenceKind: 'binary',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('bin-1', 'binary-source', 'Binary Source', 40, 140, { bitSequence: '10110100', amplitude: 1 }),
    ],
    starterWires: [],
  },
  {
    id: 'dig-qpsk-vs-bpsk',
    title: 'Compare QPSK vs. BPSK',
    category: 'digital',
    difficulty: 'Advanced',
    objective: 'Compare spectral efficiency and constellation geometry of BPSK (1 bit/sym) vs. QPSK (2 bits/sym).',
    theory: 'QPSK transmits two orthogonal BPSK streams (I and Q), doubling data rate in the same bandwidth while placing four constellation points at ±45° and ±135°.',
    problemStatement: 'Build parallel BPSK and QPSK chains from a common bit source and compare their constellations and spectra.',
    givenParams: [
      { label: 'Bit Pattern', value: '110010011011' },
      { label: 'Carrier Freq', value: '8000 Hz' },
    ],
    expectedBehavior: 'BPSK displays 2 antipodal points; QPSK displays 4 quadrant points carrying 2 bits per symbol.',
    observationsToMake: 'Compare symbol rate and occupied bandwidth between both schemes.',
    requiredComponents: ['Binary Sequence Source', 'BPSK Modulator', 'QPSK Modulator', 'Constellation Diagram Output', 'Frequency-Domain Output'],
    recommendedBlockKinds: ['binary-source', 'bpsk-mod', 'qpsk-mod', 'constellation-output', 'freq-output'],
    constructionInstructions: [
      'Feed the Binary Source into both a BPSK Modulator and a QPSK Modulator.',
      'Attach Constellation Diagram Outputs to both modulators.',
    ],
    testingProcedure: [
      'Count unique constellation states for each modulator.',
      'Compare occupied bandwidth at equal bit rate.',
    ],
    resultsGuide: 'Contrast bits/symbol, Euclidean distance, and bandwidth efficiency.',
    conclusion: 'QPSK doubles spectral efficiency over BPSK at the same BER vs E_b/N_0.',
    hints: ['Watch the inspector telemetry for symbol rate vs bit rate.'],
    referenceKind: 'binary',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('bin-1', 'binary-source', 'Shared Bits', 40, 180, { bitSequence: '110010011011', amplitude: 1 }),
    ],
    starterWires: [],
  },
  {
    id: 'dig-ber-noise',
    title: 'Effect of Noise on BER',
    category: 'digital',
    difficulty: 'Intermediate',
    objective: 'Measure how Bit Error Rate (BER) increases exponentially as channel SNR decreases.',
    theory: 'For coherent BPSK in AWGN, BER = Q(√(2E_b/N_0)). Small reductions in SNR near 0–8 dB cause dramatic increases in error rate.',
    problemStatement: 'Connect BPSK Mod → AWGN Channel → BPSK Demod and sweep SNR through 20, 12, 6, 3, and 0 dB.',
    givenParams: [
      { label: 'SNR Sweep', value: '20, 12, 6, 3, 0 dB' },
      { label: 'Bits Tested', value: '16 bits' },
    ],
    expectedBehavior: 'BER ≈ 0% at 20 dB and rises clearly as SNR approaches 0 dB.',
    observationsToMake: 'Log exact bit errors and constellation scatter at each SNR point.',
    requiredComponents: ['Binary Sequence Source', 'BPSK Modulator', 'AWGN Channel', 'BPSK Demodulator', 'Digital Binary Output', 'Constellation Diagram Output'],
    recommendedBlockKinds: ['binary-source', 'bpsk-mod', 'awgn-channel', 'bpsk-demod', 'binary-output', 'constellation-output'],
    constructionInstructions: [
      'Build Binary Source → BPSK Mod → AWGN Channel → BPSK Demod.',
      'Connect Digital Binary Output and Constellation Output.',
    ],
    testingProcedure: [
      'Disable noise first to verify zero baseline errors.',
      'Enable noise and step SNR downward, recording BER at each value.',
    ],
    resultsGuide: 'Plot measured BER versus SNR (dB).',
    conclusion: 'Digital links exhibit a sharp waterfall error curve governed by SNR.',
    hints: ['Keep noise seed fixed when comparing different modulation schemes fairly.'],
    referenceKind: 'binary',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('bin-1', 'binary-source', '16-Bit Stream', 40, 140, { bitSequence: '1011001011100101', amplitude: 1 }),
      starterNode('ch-1', 'awgn-channel', 'AWGN Channel', 480, 140, { noiseEnabled: true, snrDb: 12, noisePowerGain: 1, seed: 42 }),
    ],
    starterWires: [],
  },
  {
    id: 'dig-complete-chain',
    title: 'Complete Digital Communication Chain',
    category: 'digital',
    difficulty: 'Advanced',
    objective: 'Assemble the end-to-end ADC → PCM → QPSK → AWGN → Demod → PCM Decode link.',
    theory: 'Real digital radios cascade source coding (sampling/quantization/PCM), channel modulation (BPSK/QPSK/QAM), noisy transmission, and inverse receiver stages.',
    problemStatement: 'Convert a 1 kHz sine wave into digital bits, transmit over QPSK with AWGN, and reconstruct the analog wave at the receiver.',
    givenParams: [
      { label: 'Source', value: '1 kHz Sine (1.5 V)' },
      { label: 'Quantizer', value: '3-bit Uniform' },
      { label: 'Channel', value: 'AWGN 18 dB' },
    ],
    expectedBehavior: 'Every stage shows valid domain transformation: Continuous → Sampled → Quantized → Binary → Passband → Binary → Reconstructed.',
    observationsToMake: 'Probe each wire along the chain and record how domain type changes.',
    requiredComponents: ['Sine Wave Generator', 'Sample & Hold', 'Uniform Quantizer', 'PCM Encoder', 'QPSK Modulator', 'AWGN Channel', 'QPSK Demodulator', 'PCM Decoder'],
    recommendedBlockKinds: ['sine', 'sample-hold', 'uniform-quantizer', 'pcm-encoder', 'qpsk-mod', 'awgn-channel', 'qpsk-demod', 'pcm-decoder', 'reconstructed-output'],
    constructionInstructions: [
      'Chain Sine → Sampler → Quantizer → PCM Encoder.',
      'Continue PCM Encoder → QPSK Mod → AWGN → QPSK Demod → PCM Decoder.',
      'Attach Reconstructed Signal Output at the final block.',
    ],
    testingProcedure: [
      'Verify zero errors at 25 dB SNR.',
      'Lower SNR to 4 dB and listen/inspect reconstruction degradation.',
    ],
    resultsGuide: 'Document signal domain, peak amplitude, and bandwidth at every stage.',
    conclusion: 'Cascaded digital systems separate source fidelity (n, f_s) from channel robustness (modulation, SNR).',
    hints: ['Zoom out slightly using the toolbar minus button to fit all 8+ blocks comfortably.'],
    referenceKind: 'sine',
    referenceFreqHz: 1000,
    referenceAmpV: 1.5,
    starterNodes: [
      starterNode('src-1', 'sine', 'Analog Message', 40, 140, { amplitude: 1.5, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },

  // ===================== SIGNAL PROCESSING (5) =====================
  {
    id: 'sp-lpf-design',
    title: 'Low-Pass Filter Design',
    category: 'signal-processing',
    difficulty: 'Beginner',
    objective: 'Isolate a low-frequency tone from a composite two-tone signal using a low-pass filter.',
    theory: 'An ideal LPF passes frequencies below cutoff f_c and attenuates components above f_c.',
    problemStatement: 'Sum a 1 kHz tone and a 6 kHz tone, then design an LPF cutoff to pass 1 kHz while rejecting 6 kHz.',
    givenParams: [
      { label: 'Low Tone', value: '1000 Hz, 1.0 V' },
      { label: 'High Tone', value: '6000 Hz, 1.0 V' },
      { label: 'Target Cutoff', value: '2500 Hz' },
    ],
    expectedBehavior: 'Before filtering, FFT shows spikes at 1 kHz and 6 kHz. After LPF (f_c = 2.5 kHz), only 1 kHz remains.',
    observationsToMake: 'Compare time and frequency outputs before and after filtering.',
    requiredComponents: ['Sine Wave Generator', 'Adder', 'Filter', 'Frequency-Domain Output', 'Time-Domain Signal Output'],
    recommendedBlockKinds: ['sine', 'adder', 'filter', 'freq-output', 'time-output'],
    constructionInstructions: [
      'Sum the two provided sine generators using an Adder.',
      'Pass the sum into a Low-Pass Filter with cutoff = 2500 Hz.',
      'Attach Frequency-Domain Outputs before and after the filter.',
    ],
    testingProcedure: [
      'Verify 6 kHz attenuation after the filter.',
      'Try raising cutoff to 8000 Hz and confirm both tones pass.',
    ],
    resultsGuide: 'Record measured amplitude at 1 kHz and 6 kHz before vs. after filtering.',
    conclusion: 'Frequency-selective filtering cleanly separates signals occupying non-overlapping bands.',
    hints: ['Set Filter Response to "Low-Pass (LPF)" in the parameter panel.'],
    referenceKind: 'sine',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('s1', 'sine', 'Low Tone 1 kHz', 40, 80, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
      starterNode('s2', 'sine', 'High Tone 6 kHz', 40, 220, { amplitude: 1, frequency: 6000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'sp-aliasing',
    title: 'Sampling Theorem & Aliasing',
    category: 'signal-processing',
    difficulty: 'Intermediate',
    objective: 'Demonstrate aliasing when sampling below the Nyquist rate (f_s < 2f_max).',
    theory: 'Undersampling folds frequencies above f_s/2 back into baseband at f_alias = |f_0 − k·f_s|, producing irreversible distortion.',
    problemStatement: 'Sample a 3 kHz sine wave at f_s = 10 kHz (valid) and then at f_s = 4 kHz (aliased), observing the reconstructed tone.',
    givenParams: [
      { label: 'Input Tone (f_0)', value: '3000 Hz' },
      { label: 'Valid f_s', value: '10000 Hz' },
      { label: 'Aliased f_s', value: '4000 Hz' },
    ],
    expectedBehavior: 'At f_s = 4 kHz, a 3 kHz wave aliases to |3 − 4| = 1 kHz after reconstruction!',
    observationsToMake: 'Confirm the Frequency-Domain Output shows a dominant peak at 1 kHz after undersampling and reconstruction.',
    requiredComponents: ['Sine Wave Generator', 'Ideal Sampler', 'Reconstruction Filter', 'Frequency-Domain Output'],
    recommendedBlockKinds: ['sine', 'ideal-sampler', 'reconstruction-filter', 'freq-output', 'sampled-output'],
    constructionInstructions: [
      'Chain Sine (3 kHz) → Ideal Sampler → Reconstruction Filter (LPF 2 kHz).',
      'Attach Frequency-Domain Output after the reconstruction filter.',
    ],
    testingProcedure: [
      'Run at f_s = 10 kHz (no alias warning).',
      'Drop f_s to 4 kHz and record the false alias peak near 1 kHz.',
    ],
    resultsGuide: 'Document predicted vs. measured alias frequency.',
    conclusion: 'Anti-aliasing filtering and sampling above 2f_max are mandatory to prevent spectral folding.',
    hints: ['Expected alias frequency = |f_0 − f_s| = |3000 − 4000| = 1000 Hz.'],
    referenceKind: 'sampled',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('src-1', 'sine', '3 kHz Tone', 50, 140, { amplitude: 1, frequency: 3000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'sp-audio-analysis',
    title: 'Audio Signal Analysis',
    category: 'signal-processing',
    difficulty: 'Beginner',
    objective: 'Inspect harmonic speech-band audio in time, frequency, and playable audio output.',
    theory: 'Speech and music signals contain a fundamental pitch plus multiple harmonics across a broadband envelope.',
    problemStatement: 'Connect an Audio Signal Input (or upload your own WAV/MP3) to Time-Domain, Frequency-Domain, and playable Audio Output blocks.',
    givenParams: [
      { label: 'Default Pitch', value: '600 Hz multi-formant' },
      { label: 'Amplitude', value: '1.0 V' },
    ],
    expectedBehavior: 'Multiple harmonic peaks appear in the spectrum and the Audio Output block plays the actual connected signal.',
    observationsToMake: 'Identify the fundamental and top two harmonic frequencies.',
    requiredComponents: ['Audio Signal Input', 'Time-Domain Signal Output', 'Frequency-Domain Output', 'Audio Output'],
    recommendedBlockKinds: ['audio-input', 'time-output', 'freq-output', 'audio-output'],
    constructionInstructions: [
      'Use the Audio Signal Input block (upload a real file if desired).',
      'Connect Time-Domain Output, Frequency-Domain Output, and Audio Output.',
    ],
    testingProcedure: [
      'Inspect harmonics on the FFT spectrum.',
      'Press Play inside the Audio Output block to audition the signal.',
    ],
    resultsGuide: 'List fundamental frequency, harmonic spread, and approximate bandwidth.',
    conclusion: 'Real audio exhibits rich harmonic structure across the audible spectrum.',
    hints: ['Audio Output plays the actual synthesized or uploaded buffer connected to its input port!'],
    referenceKind: 'sine',
    referenceFreqHz: 600,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('aud-1', 'audio-input', 'Audio Source', 60, 140, { amplitude: 1, frequency: 600, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'sp-time-vs-freq',
    title: 'Time vs. Frequency Domain Comparison',
    category: 'signal-processing',
    difficulty: 'Beginner',
    objective: 'Compare Sine, Square, and Triangle waveforms side-by-side in both time and frequency.',
    theory: 'Smooth sinusoids contain 1 harmonic; triangle waves decay as 1/n² (odd harmonics); square waves decay slowly as 1/n (odd harmonics).',
    problemStatement: 'Generate a 1 kHz Square wave and inspect its odd harmonic series (1, 3, 5, 7 kHz) against a pure 1 kHz Sine wave.',
    givenParams: [
      { label: 'Fundamental Freq', value: '1000 Hz' },
      { label: 'Amplitude', value: '1.0 V' },
    ],
    expectedBehavior: 'Square FFT clearly displays odd harmonics at 1, 3, 5, 7 kHz decaying at 1/n.',
    observationsToMake: 'Verify even harmonics (2, 4, 6 kHz) are absent from symmetric square/triangle waves.',
    requiredComponents: ['Square Wave Generator', 'Sine Wave Generator', 'Time-Domain Signal Output', 'Frequency-Domain Output'],
    recommendedBlockKinds: ['square', 'sine', 'time-output', 'freq-output'],
    constructionInstructions: [
      'Connect both Square and Sine generators to separate Time and Frequency Output blocks.',
    ],
    testingProcedure: [
      'Measure amplitude of 1st, 3rd, and 5th harmonics.',
      'Check ratio A_3 / A_1 ≈ 1/3 for square wave.',
    ],
    resultsGuide: 'Tabulate harmonic amplitudes vs. Fourier series predictions.',
    conclusion: 'Sharp time-domain edges require high-frequency harmonic content in the frequency domain.',
    hints: ['Try replacing the Square block with a Triangle Wave Generator to observe 1/n² roll-off.'],
    referenceKind: 'sine',
    referenceFreqHz: 1000,
    referenceAmpV: 1,
    starterNodes: [
      starterNode('sq-1', 'square', '1 kHz Square', 60, 80, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
      starterNode('sin-1', 'sine', '1 kHz Sine', 60, 220, { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
    ],
    starterWires: [],
  },
  {
    id: 'sp-noise-filtering',
    title: 'Filtering Effect on Additive Noise',
    category: 'signal-processing',
    difficulty: 'Intermediate',
    objective: 'Improve SNR of a noisy baseband tone by attenuating out-of-band noise with a Low-Pass Filter.',
    theory: 'Passing white noise through a filter of bandwidth B removes all noise energy above B while keeping the desired tone inside the passband intact.',
    problemStatement: 'Add white Gaussian noise to a 1 kHz sine wave, then pass the noisy sum through an LPF (f_c = 1800 Hz) and measure SNR improvement.',
    givenParams: [
      { label: 'Signal', value: '1 kHz Sine (1.5 V)' },
      { label: 'Noise RMS', value: '0.7 V White' },
      { label: 'LPF Cutoff', value: '1800 Hz' },
    ],
    expectedBehavior: 'Noisy sum looks jagged with flat noise floor; after LPF, high-frequency fuzz vanishes and correlation with the clean sine improves dramatically.',
    observationsToMake: 'Compare RMSE and FFT noise floor before vs. after filtering.',
    requiredComponents: ['Sine Wave Generator', 'Noise Generator', 'Adder', 'Filter', 'Reconstructed Signal Output', 'Frequency-Domain Output'],
    recommendedBlockKinds: ['sine', 'noise-gen', 'adder', 'filter', 'reconstructed-output', 'freq-output'],
    constructionInstructions: [
      'Sum the Sine Generator and Noise Generator using an Adder.',
      'Route the noisy sum into a Low-Pass Filter set to 1800 Hz.',
      'Attach Frequency-Domain and Reconstructed Outputs after the filter.',
    ],
    testingProcedure: [
      'Compare noisy input RMS against filtered output RMS.',
      'Lower cutoff to 500 Hz and note why filtering too aggressively destroys the message.',
    ],
    resultsGuide: 'Report noise power reduction and optimal filter cutoff trade-off.',
    conclusion: 'Matched band-limiting maximizes SNR by rejecting out-of-band noise without distorting the signal.',
    hints: ['Check "Enable Noise" vs lowering cutoff to see the sweet spot just above 1000 Hz.'],
    referenceKind: 'filtered',
    referenceFreqHz: 1000,
    referenceAmpV: 1.5,
    starterNodes: [
      starterNode('src-1', 'sine', 'Clean 1 kHz Tone', 40, 80, { amplitude: 1.5, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' }),
      starterNode('ng-1', 'noise-gen', 'White Noise', 40, 220, { rmsV: 0.7, noiseType: 'white', seed: 101, fs: '100000' }),
    ],
    starterWires: [],
  },
];

export function loadCustomExperiments(): ExperimentTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_EXPERIMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadAllExperiments(): ExperimentTemplate[] {
  const custom = loadCustomExperiments();
  const customIds = new Set(custom.map((e) => e.id));
  return [...custom, ...BUILTIN_EXPERIMENTS.filter((e) => !customIds.has(e.id))];
}

export function saveCustomExperiment(exp: ExperimentTemplate): ExperimentTemplate[] {
  const existing = loadCustomExperiments();
  const updated = [{ ...exp, isCustom: true, updatedAt: new Date().toISOString() }, ...existing.filter((e) => e.id !== exp.id)];
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOM_EXPERIMENTS_KEY, JSON.stringify(updated));
  }
  return loadAllExperiments();
}

export function deleteCustomExperiment(id: string): ExperimentTemplate[] {
  const updated = loadCustomExperiments().filter((e) => e.id !== id);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOM_EXPERIMENTS_KEY, JSON.stringify(updated));
  }
  return loadAllExperiments();
}

export function loadAllSavedWorkspaces(): Record<string, SavedExperimentWorkspace> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SAVED_WORKSPACES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadExperimentWorkspace(experimentId: string): SavedExperimentWorkspace | null {
  return loadAllSavedWorkspaces()[experimentId] ?? null;
}

export function saveExperimentWorkspace(ws: SavedExperimentWorkspace): void {
  if (typeof window === 'undefined') return;
  const all = loadAllSavedWorkspaces();
  all[ws.experimentId] = { ...ws, savedAt: new Date().toISOString() };
  window.localStorage.setItem(SAVED_WORKSPACES_KEY, JSON.stringify(all));
}

export function clearExperimentWorkspace(experimentId: string): void {
  if (typeof window === 'undefined') return;
  const all = loadAllSavedWorkspaces();
  delete all[experimentId];
  window.localStorage.setItem(SAVED_WORKSPACES_KEY, JSON.stringify(all));
}
