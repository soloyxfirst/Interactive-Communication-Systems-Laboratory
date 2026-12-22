import type { SystemBlockId } from '../dsp/types';

export interface CourseNotebookLink {
  id: string;
  title: string;
  scope: string;
  url: string;
}

export const COURSE_NOTEBOOKS: CourseNotebookLink[] = [
  {
    id: 'all-comm',
    title: 'All Communication Systems',
    scope: 'Complete course reference',
    url: 'https://notebook.google.com/notebook/13eacf92-bfdf-48a3-8b96-674d0afc276c',
  },
  {
    id: 'am-modulator',
    title: 'AM Modulator & Demodulation',
    scope: 'AM, DSB-SC, SSB, VSB',
    url: 'https://notebook.google.com/notebook/c814bc49-6933-41fe-866b-8346018bce62',
  },
  {
    id: 'angle-modulation',
    title: 'Angle Modulation',
    scope: 'FM & PM, Carson rule, PLL',
    url: 'https://notebook.google.com/notebook/71edee26-a509-4022-bd7a-43c10199b60a',
  },
  {
    id: 'channel-noise',
    title: 'Channel & Noise',
    scope: 'AWGN, FSPL, SNR, Link Budget',
    url: 'https://notebook.google.com/notebook/d92a2110-d711-4922-9738-18704821d1bc',
  },
  {
    id: 'digital-modulation',
    title: 'Digital Modulation',
    scope: 'ASK, FSK, BPSK, QPSK, QAM',
    url: 'https://notebook.google.com/notebook/4ff16592-70a8-451d-a15b-27e342ae6803',
  },
];

export interface StudyConcept {
  id: string;
  order: number;
  title: string;
  category: 'Foundations' | 'Domains & Spectra' | 'Modulation & Carrier' | 'Channel & Noise' | 'Time-Frequency & Sampling';
  highlightBlock: SystemBlockId;
  highlightConnection: string;
  explanation: string;
  mathDefinition: string;
  physicalMeaning: string;
  engineeringApplication: string;
  visualType: 'system-flow' | 'analog-digital' | 'time-freq-phasor' | 'am-fm-pm' | 'channel-snr' | 'stft-sampling';
  notebookUrl?: string;
  notebookLabel?: string;
}

const ALL_COMM_URL = 'https://notebook.google.com/notebook/13eacf92-bfdf-48a3-8b96-674d0afc276c';
const AM_MOD_URL = 'https://notebook.google.com/notebook/c814bc49-6933-41fe-866b-8346018bce62';
const ANGLE_MOD_URL = 'https://notebook.google.com/notebook/71edee26-a509-4022-bd7a-43c10199b60a';
const CHANNEL_NOISE_URL = 'https://notebook.google.com/notebook/d92a2110-d711-4922-9738-18704821d1bc';
const DIGITAL_MOD_URL = 'https://notebook.google.com/notebook/4ff16592-70a8-451d-a15b-27e342ae6803';

export const STUDY_CONCEPTS: StudyConcept[] = [
  {
    id: 'comm-system',
    order: 1,
    title: 'What is a Communication System?',
    category: 'Foundations',
    highlightBlock: 'info-source',
    highlightConnection: 'conn-source-transducer',
    explanation:
      'A communication system transfers information from a source at one point in space and time to a destination at another point across a physical medium (channel). Because channels attenuate signals and inject noise, transmitters encode information onto robust waveforms and receivers reconstruct it.',
    mathDefinition: 'y(t) = R{ α · T{m(t)} + n(t) } ≈ m(t - τ_d)',
    physicalMeaning:
      'Energy carrying information propagates as an electromagnetic wave or guided voltage/optical pulse, fighting attenuation (α) and random thermal agitation (n(t)).',
    engineeringApplication:
      'Cellular 5G links, satellite telemetry, FM radio broadcasting, and fiber-optic internet backbones.',
    visualType: 'system-flow',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'what-is-signal',
    order: 2,
    title: 'What is a Signal?',
    category: 'Foundations',
    highlightBlock: 'input-transducer',
    highlightConnection: 'conn-transducer-proc',
    explanation:
      'A signal is any physical quantity—such as voltage, current, acoustic pressure, or electromagnetic field intensity—that varies with one or more independent variables (usually time) to convey information.',
    mathDefinition: 'x(t): ℝ → ℝ   (1D time-varying signal)',
    physicalMeaning:
      'Represents instantaneous measurable energy or displacement proportional to a physical state, such as microphone diaphragm velocity.',
    engineeringApplication:
      'Baseband speech waveforms (300–3400 Hz), ECG biopotentials, and radar return echoes.',
    visualType: 'analog-digital',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'analog-digital',
    order: 3,
    title: 'Analog and Digital Signals',
    category: 'Foundations',
    highlightBlock: 'info-source',
    highlightConnection: 'conn-source-transducer',
    explanation:
      'An analog signal takes a continuum of amplitude values over a continuous range, whereas a digital signal takes values from a finite discrete alphabet (e.g., {0, 1} or 16-QAM constellation points).',
    mathDefinition: 'Analog: x(t) ∈ [−A, +A]   |   Digital: s_k ∈ {A_0, A_1, ..., A_{M-1}}',
    physicalMeaning:
      'Analog preserves infinite amplitude resolution but accumulates noise irreversibly; digital quantizes amplitudes into symbols so repeaters can regenerate exact bit states.',
    engineeringApplication:
      'AM/FM broadcast radio (analog) vs. Wi-Fi OFDM QAM links and Ethernet (digital).',
    visualType: 'analog-digital',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'continuous-discrete',
    order: 4,
    title: 'Continuous-Time and Discrete-Time Signals',
    category: 'Foundations',
    highlightBlock: 'input-processing',
    highlightConnection: 'conn-proc-mod',
    explanation:
      'Continuous-time signals x(t) are defined at every real instant t ∈ ℝ. Discrete-time signals x[n] = x(nT_s) are defined only at integer sample indices separated by sampling interval T_s = 1/f_s.',
    mathDefinition: 'x[n] = x(n · T_s),   T_s = 1 / f_s',
    physicalMeaning:
      'Digital Signal Processors (DSPs) and this simulator operate on discrete sequences x[n] stored in memory while representing continuous physical waveforms.',
    engineeringApplication:
      'Analog-to-Digital Converters (ADCs) in Software-Defined Radios (SDRs) and digital oscilloscopes.',
    visualType: 'stft-sampling',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'time-domain',
    order: 5,
    title: 'Time Domain',
    category: 'Domains & Spectra',
    highlightBlock: 'input-transducer',
    highlightConnection: 'conn-mod-tx',
    explanation:
      'The time domain plots instantaneous signal amplitude against elapsed time t, revealing waveform shape, peak voltage, zero crossings, duty cycle, and envelope variations.',
    mathDefinition: 's(t) = A(t) cos(θ(t))   over   t ∈ [0, T]',
    physicalMeaning:
      'Equivalent to observing a live voltage trace on a laboratory oscilloscope screen.',
    engineeringApplication:
      'Diagnosing AM overmodulation (envelope inversion), diode clipping, and impulse noise spikes.',
    visualType: 'time-freq-phasor',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'frequency-domain',
    order: 6,
    title: 'Frequency Domain',
    category: 'Domains & Spectra',
    highlightBlock: 'modulator',
    highlightConnection: 'conn-mod-tx',
    explanation:
      'The frequency domain decomposes a signal into its constituent sinusoidal frequencies, revealing where signal energy resides across the spectrum—including carrier lines and upper/lower sidebands.',
    mathDefinition: 'X(f) = ∫_{-∞}^{∞} x(t) e^{-j2πft} dt',
    physicalMeaning:
      'Equivalent to viewing a spectrum analyzer to verify spectral occupancy, adjacent-channel interference, and carrier suppression.',
    engineeringApplication:
      'RF spectrum compliance, sideband verification in SSB/DSB-SC, and filter cutoff design.',
    visualType: 'time-freq-phasor',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'phasor-domain',
    order: 7,
    title: 'Phasor Domain',
    category: 'Domains & Spectra',
    highlightBlock: 'modulator',
    highlightConnection: 'conn-mod-tx',
    explanation:
      'A phasor represents a sinusoidal steady-state signal as a complex vector V = V_m ∠φ rotating counterclockwise at angular frequency ω, whose real-axis projection equals V_m cos(ωt + φ). Importantly, conventional single-frequency phasor diagrams apply only to sinusoidal steady-state signals—not arbitrary broadband noise.',
    mathDefinition: 'v(t) = Re{ V_m e^{jφ} · e^{jωt} },   V = V_m(cos φ + j sin φ)',
    physicalMeaning:
      'In AM, upper and lower sideband phasors rotate in opposite directions (+ω_m and −ω_m) around the carrier phasor, explaining why amplitude varies while phase remains aligned.',
    engineeringApplication:
      'I/Q constellation analysis in QPSK/QAM, Costas Loop phase-error tracking, and Narrowband FM visualization.',
    visualType: 'time-freq-phasor',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'amplitude-spectrum',
    order: 8,
    title: 'Amplitude Spectrum',
    category: 'Domains & Spectra',
    highlightBlock: 'modulator',
    highlightConnection: 'conn-mod-tx',
    explanation:
      'The amplitude (magnitude) spectrum |X(f)| shows the strength of each frequency component present in a signal, measured in Volts or decibels (dB).',
    mathDefinition: '|X(f)| = √( Re{X(f)}² + Im{X(f)}² )',
    physicalMeaning:
      'Peaks mark dominant sinusoidal tones or carrier/sideband lines; flat floors reveal white noise.',
    engineeringApplication:
      'Measuring AM modulation index directly from sideband-to-carrier peak ratios: μ = 2·A_SB / A_c.',
    visualType: 'time-freq-phasor',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'phase-spectrum',
    order: 9,
    title: 'Phase Spectrum',
    category: 'Domains & Spectra',
    highlightBlock: 'demodulator',
    highlightConnection: 'conn-channel-rx',
    explanation:
      'The phase spectrum ∠X(f) plots the initial phase angle (in radians or degrees) of each frequency bin relative to a cosine reference.',
    mathDefinition: '∠X(f) = atan2( Im{X(f)}, Re{X(f)} )',
    physicalMeaning:
      'Determines how sinusoidal components align in time; linear phase delay shifts a waveform without distorting its shape, whereas nonlinear phase causes dispersion.',
    engineeringApplication:
      'Evaluating phase distortion in filters and synchronizing local oscillators in coherent receivers.',
    visualType: 'time-freq-phasor',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'power-spectrum',
    order: 10,
    title: 'Power Spectrum (PSD)',
    category: 'Domains & Spectra',
    highlightBlock: 'channel',
    highlightConnection: 'conn-channel-rx',
    explanation:
      'The Power Spectral Density (PSD) describes how signal or noise power is distributed per unit frequency (W/Hz or dBm/Hz), essential for analyzing random processes like noise.',
    mathDefinition: 'S_xx(f) = lim_{T→∞} E{|X_T(f)|²} / T   [W/Hz]',
    physicalMeaning:
      'Integrating S_xx(f) over a receiver filter passband B gives the exact average noise or signal power inside that band.',
    engineeringApplication:
      'Computing thermal noise power P_N = kTB and distinguishing white (flat PSD) from pink (1/f) noise.',
    visualType: 'channel-snr',
    notebookUrl: CHANNEL_NOISE_URL,
    notebookLabel: 'Channel & Noise Notebook',
  },
  {
    id: 'fourier-transform',
    order: 11,
    title: 'Fourier Transform & FFT',
    category: 'Domains & Spectra',
    highlightBlock: 'modulator',
    highlightConnection: 'conn-mod-tx',
    explanation:
      'The Fourier Transform maps any finite-energy or periodic signal between time and frequency domains without losing information. Digital analyzers compute it efficiently via the Fast Fourier Transform (FFT) with windowing to control spectral leakage.',
    mathDefinition: 'X[k] = ∑_{n=0}^{N-1} w[n]·x[n]·e^{-j2πkn/N}',
    physicalMeaning:
      'Projects the signal onto orthogonal complex exponential basis functions; windowing (Hann, Hamming, Blackman) tapers frame edges to suppress sidelobes.',
    engineeringApplication:
      'Real-time spectral monitoring, OFDM subcarrier demodulation, and harmonic distortion measurement.',
    visualType: 'time-freq-phasor',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'bandwidth',
    order: 12,
    title: 'Bandwidth',
    category: 'Domains & Spectra',
    highlightBlock: 'transmitter',
    highlightConnection: 'conn-tx-channel',
    explanation:
      'Bandwidth B is the width of the frequency range occupied by a signal’s significant spectral energy. AM requires 2f_m, SSB requires f_m, and FM obeys Carson’s Rule: BW ≈ 2(Δf + f_m).',
    mathDefinition: 'BW_AM = 2f_m  |  BW_SSB = f_m  |  BW_FM ≈ 2(Δf + f_m)',
    physicalMeaning:
      'Wider bandwidth allows higher data rates or noise immunity (as in Wideband FM) at the cost of scarce RF spectrum.',
    engineeringApplication:
      'Allocating 200 kHz FM broadcast channels vs. 10 kHz AM channels and 5G millimeter-wave bands.',
    visualType: 'am-fm-pm',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'carrier-signals',
    order: 13,
    title: 'Carrier Signals',
    category: 'Modulation & Carrier',
    highlightBlock: 'modulator',
    highlightConnection: 'conn-mod-tx',
    explanation:
      'A carrier wave is a steady, high-frequency sinusoid c(t) = A_c cos(2πf_c t) whose amplitude, frequency, or phase is varied by the baseband message.',
    mathDefinition: 'c(t) = A_c cos(2πf_c t + φ_c),   with f_c ≫ f_m',
    physicalMeaning:
      'High carrier frequencies shorten required antenna length (λ/4) and allow multiple transmitters to share space at distinct carrier frequencies.',
    engineeringApplication:
      'Crystal local oscillators in AM, FM, and superheterodyne transceivers.',
    visualType: 'am-fm-pm',
    notebookUrl: AM_MOD_URL,
    notebookLabel: 'AM Modulator & Amplitude Modulation Notebook',
  },
  {
    id: 'modulation-demodulation',
    order: 14,
    title: 'Amplitude Modulation & Demodulation (AM, DSB-SC, SSB, VSB)',
    category: 'Modulation & Carrier',
    highlightBlock: 'demodulator',
    highlightConnection: 'conn-demod-outproc',
    explanation:
      'Amplitude modulation scales the carrier envelope in proportion to m(t) via standard AM, DSB-SC, SSB, or VSB architectures (Square-Law, Switching, Balanced, Ring, Hartley, Weaver). Demodulation recovers m(t) via diode envelope detection, square-law filtering, coherent synchronous mixing, or a Costas Loop.',
    mathDefinition: 's_AM(t) = A_c[1 + μ m_n(t)]cos(ω_c t)  |  s_DSB(t) = A_c m(t)cos(ω_c t)',
    physicalMeaning:
      'Standard AM sends a carrier reference (η ≤ 33.3% for tone) enabling simple envelope detectors; DSB-SC and SSB save power and bandwidth but require phase-locked coherent detection.',
    engineeringApplication:
      'AM broadcasting, avionics VHF voice, Costas Loop carrier recovery, and SSB HF links.',
    visualType: 'am-fm-pm',
    notebookUrl: AM_MOD_URL,
    notebookLabel: 'AM Modulator & Amplitude Modulation Notebook',
  },
  {
    id: 'angle-modulation',
    order: 15,
    title: 'Angle Modulation (FM & PM)',
    category: 'Modulation & Carrier',
    highlightBlock: 'modulator',
    highlightConnection: 'conn-mod-tx',
    explanation:
      'Angle modulation maintains a constant carrier amplitude A_c while embedding the message m(t) inside the instantaneous angle θ_i(t) — either linearly as Phase Modulation (PM) or via its time integral as Frequency Modulation (FM), generated directly via VCOs or indirectly via Armstrong’s method.',
    mathDefinition: 's_FM(t) = A_c cos(2πf_c t + 2πk_f ∫m(τ)dτ),   BW ≈ 2(Δf + f_m) = 2(β + 1)f_m',
    physicalMeaning:
      'Because amplitude stays constant, angle-modulated signals tolerate nonlinear Class-C amplifiers and trade wider RF bandwidth (Carson’s Rule) for superior SNR gain via PLLs, slope discriminators, and de-emphasis filters.',
    engineeringApplication:
      'VHF FM radio broadcasting, two-way emergency mobile radio, and satellite telemetry.',
    visualType: 'am-fm-pm',
    notebookUrl: ANGLE_MOD_URL,
    notebookLabel: 'Angle Modulation (FM & PM) Notebook',
  },
  {
    id: 'digital-modulation',
    order: 16,
    title: 'Digital Modulation (ASK, FSK, BPSK, QPSK, QAM)',
    category: 'Modulation & Carrier',
    highlightBlock: 'modulator',
    highlightConnection: 'conn-mod-tx',
    explanation:
      'Digital passband modulation maps binary sequences {b_k} into discrete carrier states: Amplitude-Shift Keying (ASK), Frequency-Shift Keying (FSK), Phase-Shift Keying (BPSK, QPSK), and Quadrature Amplitude Modulation (16-QAM) using orthogonal I/Q basis carriers.',
    mathDefinition: 's(t) = I_k p(t) cos(2πf_c t) − Q_k p(t) sin(2πf_c t),   R_s = R_b / log₂(M)',
    physicalMeaning:
      'Higher-order constellations like QPSK and 16-QAM pack multiple bits per symbol to boost spectral efficiency at the cost of tighter decision boundaries and higher required E_b/N_0.',
    engineeringApplication:
      '5G NR, Wi-Fi (802.11ax OFDM QAM), Bluetooth (GFSK), and DVB-S2 satellite modems.',
    visualType: 'analog-digital',
    notebookUrl: DIGITAL_MOD_URL,
    notebookLabel: 'Digital Modulation Notebook',
  },
  {
    id: 'noise-interference',
    order: 17,
    title: 'Noise and Interference',
    category: 'Channel & Noise',
    highlightBlock: 'noise-generator',
    highlightConnection: 'conn-noise-channel',
    explanation:
      'Noise is unwanted random disturbance added during transmission or amplification: Thermal White Gaussian Noise (flat PSD), Pink (1/f), Brownian (1/f²), Blue (f), and Impulse bursts.',
    mathDefinition: 'r(t) = α s(t) + n(t),   p(n) = (1/√(2πσ²)) exp(−n²/(2σ²))',
    physicalMeaning:
      '99.7% of Gaussian noise amplitudes lie within ±3σ of zero; thermal agitation sets a universal floor of −174 dBm/Hz at 290 K.',
    engineeringApplication:
      'Designing Low-Noise Amplifiers (LNAs) and evaluating FM pre-emphasis noise immunity.',
    visualType: 'channel-snr',
    notebookUrl: CHANNEL_NOISE_URL,
    notebookLabel: 'Channel & Noise Notebook',
  },
  {
    id: 'snr',
    order: 18,
    title: 'Signal-to-Noise Ratio (SNR)',
    category: 'Channel & Noise',
    highlightBlock: 'channel',
    highlightConnection: 'conn-channel-rx',
    explanation:
      'SNR measures the ratio of desired signal power to corrupting noise power, expressed linearly or in decibels. Comparing pre-detection CNR with post-detection SNR reveals demodulation gain and the FM threshold effect.',
    mathDefinition: 'SNR_dB = 10 log₁₀(P_signal / P_noise) = P_r(dBm) − P_N(dBm)',
    physicalMeaning:
      'High SNR yields crisp message recovery; below ~10–12 dB pre-detection CNR, FM receivers suffer sharp threshold breakdown.',
    engineeringApplication:
      'Evaluating receiver sensitivity thresholds and pre-/post-detection performance.',
    visualType: 'channel-snr',
    notebookUrl: CHANNEL_NOISE_URL,
    notebookLabel: 'Channel & Noise Notebook',
  },
  {
    id: 'comm-channels',
    order: 19,
    title: 'Communication Channels & Path Loss',
    category: 'Channel & Noise',
    highlightBlock: 'channel',
    highlightConnection: 'conn-tx-channel',
    explanation:
      'Physical channels attenuate signals differently: wired cables (Coax RG-59, Cat5e, Optical Fiber) lose energy exponentially with length α(dB/m)×L, while wireless links obey the Friis inverse-square spherical spreading law (FSPL).',
    mathDefinition: 'FSPL(dB) = 20 log₁₀(4π R f / c)   |   P_r = P_t + G_t + G_r − L_total',
    physicalMeaning:
      'Even a 10 kW FM broadcast transmitter yields only micro-watts (−36.4 dBm) at 50 km, making high-gain antennas and sensitive receivers indispensable.',
    engineeringApplication:
      'RF link budget engineering, cable plant sizing, and satellite ground-station design.',
    visualType: 'channel-snr',
    notebookUrl: CHANNEL_NOISE_URL,
    notebookLabel: 'Channel & Noise Notebook',
  },
  {
    id: 'waterfall-spectrogram',
    order: 20,
    title: 'Waterfall & Spectrogram Representations',
    category: 'Time-Frequency & Sampling',
    highlightBlock: 'modulator',
    highlightConnection: 'conn-mod-tx',
    explanation:
      'While an FFT shows average frequency content over an entire capture, the Short-Time Fourier Transform (STFT) slides a windowed frame across time to visualize how frequency evolves—fundamental for FM, chirps, and speech.',
    mathDefinition: 'STFT{x(t)}(τ, f) = ∫ x(t) w(t − τ) e^{−j2πft} dt,   Δt · Δf ≥ 1/(4π)',
    physicalMeaning:
      'Gabor uncertainty enforces a trade-off: a short window gives sharp time resolution Δt but blurry frequency Δf; a long window sharpens Δf but smears rapid changes.',
    engineeringApplication:
      'Inspecting FM instantaneous frequency sweeps, radar Doppler shifts, and voice formants.',
    visualType: 'stft-sampling',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
  {
    id: 'sampling-reconstruction',
    order: 21,
    title: 'Sampling and Reconstruction',
    category: 'Time-Frequency & Sampling',
    highlightBlock: 'output-processing',
    highlightConnection: 'conn-outproc-dest',
    explanation:
      'The Nyquist-Shannon Sampling Theorem guarantees exact reconstruction of a bandlimited signal with highest frequency f_max if sampled at f_s > 2 f_max using an ideal low-pass reconstruction filter.',
    mathDefinition: 'f_s > 2 · f_max   (Nyquist Rate),   x(t) = ∑ x[n] sinc(f_s(t − nT_s))',
    physicalMeaning:
      'Sampling below 2f_max folds high-frequency energy back into lower bins as aliasing distortion.',
    engineeringApplication:
      'Choosing ADC sampling rates in SDRs and designing anti-aliasing / reconstruction filters.',
    visualType: 'stft-sampling',
    notebookUrl: ALL_COMM_URL,
    notebookLabel: 'Complete Communication Systems Notebook',
  },
];
