import type { ExperimentTemplate } from './experiments';
import type { LabBlockKind, LabNode } from '../lab/types';
import type { PropagationChannelModel } from '../dsp/propagation';

export type PropagationExperimentId =
  | 'prop-fspl'
  | 'prop-ionospheric'
  | 'prop-multipath-2d'
  | 'prop-fading'
  | 'prop-compare';

export interface PropagationEquationItem {
  label: string;
  latex: string;
  description: string;
}

export interface PropagationExperimentDef {
  id: PropagationExperimentId;
  number: number;
  title: string;
  shortTitle: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  channelModel: PropagationChannelModel;
  objective: string;
  theory: string;
  modelNote?: string;
  givenParams: Array<{ label: string; value: string }>;
  constructionTask: string[];
  expectedObservations: string[];
  equations: PropagationEquationItem[];
  resultsAnalysis: string;
  studentQuestions: string[];
  sandboxTemplate: ExperimentTemplate;
}

function makeStarter(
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

export const PROPAGATION_EXPERIMENTS: PropagationExperimentDef[] = [
  {
    id: 'prop-fspl',
    number: 1,
    title: 'Free-Space Propagation and Path Loss',
    shortTitle: 'Free-Space Path Loss',
    difficulty: 'Beginner',
    channelModel: 'fspl',
    objective:
      'Apply the Friis transmission equation to quantify free-space path loss (FSPL) as a function of carrier frequency, link distance, and antenna gains, then verify the 6 dB per doubling of distance rule in the Sandbox.',
    theory:
      'In an unobstructed, lossless free-space medium, electromagnetic energy radiates spherically from an isotropic source, causing power density to fall off as 1/(4πd²). An ideal receiving antenna of effective aperture A_e = G_r λ² / (4π) captures only a tiny fraction of that wavefront. Because A_e shrinks with λ², higher carrier frequencies experience greater FSPL even at identical distances.',
    givenParams: [
      { label: 'TX Power (P_t)', value: '20 dBm (100 mW)' },
      { label: 'Carrier Frequency (f_c)', value: '900 MHz (λ = 0.333 m)' },
      { label: 'TX / RX Antenna Gains', value: 'G_t = 2 dBi, G_r = 2 dBi' },
      { label: 'Link Distance (d)', value: '0.1 km to 20 km' },
    ],
    constructionTask: [
      'Start from the Sine Wave Generator and AM Modulator already placed on the Sandbox canvas (left unwired).',
      'Add a Free-Space Path Loss Channel block from the Communication Channel library.',
      'Add an AM Demodulator (or Envelope Detector) plus Time-Domain and Frequency-Domain Outputs.',
      'Wire the chain: Sine → AM Mod → FSPL Channel → AM Demod → Output, and probe the channel output.',
    ],
    expectedObservations: [
      'Doubling the distance d increases FSPL by exactly 6.02 dB and reduces received power P_r by 6.02 dB.',
      'Doubling the carrier frequency f_c (halving λ) also increases FSPL by 6.02 dB.',
      'The received waveform amplitude shrinks cleanly without adding frequency distortion when noise is disabled.',
    ],
    equations: [
      {
        label: 'Friis Transmission Equation',
        latex: 'P_r = P_t G_t G_r \\left(\\frac{\\lambda}{4\\pi d}\\right)^2',
        description: 'Links received power directly to transmit power, antenna gains, wavelength, and range.',
      },
      {
        label: 'FSPL in Decibels',
        latex: '\\text{FSPL}_{\\text{dB}} = 20\\log_{10}\\!\\left(\\frac{4\\pi d}{\\lambda}\\right) = 20\\log_{10}\\!\\left(\\frac{4\\pi d f}{c}\\right)',
        description: 'Logarithmic spreading loss; slope is +20 dB/decade (+6.02 dB per doubling of d or f).',
      },
      {
        label: 'Wavelength',
        latex: '\\lambda = \\frac{c}{f_c}, \\qquad c \\approx 2.998 \\times 10^8\\,\\text{m/s}',
        description: 'Determines the effective capturing aperture of the receive antenna.',
      },
      {
        label: 'Propagation Delay',
        latex: '\\tau = \\frac{d}{c}',
        description: 'One-way light-time travel delay across distance d.',
      },
    ],
    resultsAnalysis:
      'Compare the theoretical Friis curve P_r(d) with your measured Sandbox output power. Confirm that increasing G_t or G_r shifts the entire curve vertically upward by the same number of dB without changing the slope.',
    studentQuestions: [
      'If a 2.4 GHz link replaces a 900 MHz link at the same distance and antenna gains, how many extra dB of FSPL occur?',
      'At what distance does a 20 dBm link with 2 dBi antennas drop below a −90 dBm receiver sensitivity?',
      'Why does FSPL not mean energy is converted into heat in space?',
    ],
    sandboxTemplate: {
      id: 'prop-exp-fspl',
      title: 'Free-Space Propagation & Path Loss',
      category: 'analog',
      difficulty: 'Beginner',
      objective: 'Build an AM link through a Free-Space Path Loss channel and verify distance/frequency attenuation.',
      theory: 'Pr(dBm) = Pt + Gt + Gr − 20 log10(4πd/λ). Doubling distance drops received power by 6.02 dB.',
      problemStatement: 'Connect Sine → AM Modulator → Free-Space Path Loss Channel → AM Demodulator → Outputs. Leave wires disconnected initially and test doubling the distance parameter.',
      givenParams: [
        { label: 'P_t', value: '20 dBm' },
        { label: 'f_c', value: '900 MHz' },
        { label: 'G_t / G_r', value: '2 dBi / 2 dBi' },
        { label: 'd', value: '2 km (vary 0.5–20 km)' },
      ],
      expectedBehavior: 'Received amplitude drops smoothly as distance or RF carrier frequency increases, while signal shape remains clean without noise.',
      observationsToMake: 'Record V_rms and FSPL (dB) at d = 1 km, 2 km, and 4 km.',
      requiredComponents: ['Sine Wave', 'AM Modulator', 'Free-Space Path Loss Channel', 'AM Demodulator', 'Time-Domain Output'],
      recommendedBlockKinds: ['sine', 'am-mod', 'fspl-channel', 'am-demod', 'time-output', 'freq-output'],
      constructionInstructions: [
        'Wire the Sine Wave Generator output to the AM Modulator msg input.',
        'Add a Free-Space Path Loss (FSPL) Channel block from Communication Channel.',
        'Wire AM Modulator → FSPL Channel → AM Demodulator → Time-Domain Output.',
        'Probe the wire before and after the FSPL Channel to compare amplitudes.',
      ],
      testingProcedure: [
        'Set distance = 1 km and record channel output RMS and FSPL readout.',
        'Increase distance to 2 km and 4 km; verify FSPL rises ~6.02 dB each step.',
        'Toggle Ideal Channel on the FSPL block to verify 0 dB bypass.',
      ],
      resultsGuide: 'Compare measured ΔFSPL against the theoretical +6.02 dB per doubling of distance.',
      conclusion: 'Free-space spreading loss follows the inverse-square law and scales quadratically with carrier frequency.',
      hints: [
        'Look under Communication Channel for "Free-Space Path Loss".',
        'Use the wire inspector to compare peak/RMS voltage before and after the channel.',
      ],
      referenceKind: 'am',
      referenceFreqHz: 1000,
      referenceAmpV: 1,
      starterNodes: [
        makeStarter('st-sine', 'sine', 'Message Tone', 80, 170, { amplitude: 1, frequency: 1000 }),
        makeStarter('st-am', 'am-mod', 'AM Modulator', 320, 170, { modIndex: 0.8, carrierAmplitude: 1, carrierFrequency: 15000 }),
        makeStarter('st-fspl', 'fspl-channel', 'FSPL Channel', 570, 170, { distanceKm: 2, carrierFreqMHz: 900, txPowerDbm: 20, txGainDbi: 2, rxGainDbi: 2 }),
      ],
      starterWires: [],
    },
  },
  {
    id: 'prop-ionospheric',
    number: 2,
    title: 'Ionospheric Reflection and Skywave Propagation',
    shortTitle: 'Ionospheric Skywave',
    difficulty: 'Intermediate',
    channelModel: 'ionospheric',
    objective:
      'Analyze how HF radio waves refract from the ionosphere over a curved Earth, observe the Maximum Usable Frequency (MUF) and skip zone, and compare skywave reception against ground wave and idealized reflection.',
    theory:
      'High-frequency (HF, 3–30 MHz) waves launched skyward bend gradually inside ionized atmospheric layers (principally E and F2) when their frequency lies below the oblique Maximum Usable Frequency f_MUF = f_oF2 sec(θ_i). Lower frequencies suffer stronger D-layer absorption (∝ 1/f²), while frequencies above f_MUF penetrate the ionosphere and escape into space, creating a skip zone with severe signal loss.',
    modelNote:
      'Uses a simplified single-hop curved-Earth virtual-height refraction model with secant-law MUF and 1/f² D-layer absorption (instructional approximation, not full 3D ray tracing).',
    givenParams: [
      { label: 'Carrier Frequency (f_c)', value: '7.2 MHz (HF Band)' },
      { label: 'TX Height (h_t)', value: '25 m' },
      { label: 'RX Ground Distance', value: '950 km' },
      { label: 'Virtual Height (h_v)', value: '310 km (F2 Layer)' },
      { label: 'Conditions', value: 'Moderate / Daytime' },
    ],
    constructionTask: [
      'Wire the Signal Generator and AM Modulator to the Ionospheric Skywave Channel block.',
      'Add an AM Demodulator and both Time-Domain & Frequency-Domain Output blocks.',
      'Sweep carrierFreqMHz below and above the reported MUF to observe skip-zone penetration.',
      'Switch between quiet, moderate, and disturbed conditions and compare day vs. night absorption.',
    ],
    expectedObservations: [
      'Raising the virtual reflection height increases slant path distance d_sky and propagation delay τ.',
      'Increasing f_c toward MUF reduces D-layer absorption dramatically (improving received power).',
      'Pushing f_c above MUF causes the wave to penetrate the layer, dropping received power abruptly (skip zone).',
      'Direct ground wave attenuates far too rapidly to reach 950 km compared to skywave.',
    ],
    equations: [
      {
        label: 'Secant Law (Maximum Usable Frequency)',
        latex: 'f_{\\text{MUF}} = f_{oF2}\\sec(\\theta_i) = \\frac{f_{oF2}}{\\cos\\theta_i}',
        description: 'Highest frequency reflected back to Earth for critical frequency f_oF2 and incidence angle θ_i.',
      },
      {
        label: 'Curved-Earth Half-Hop Slant Range',
        latex: 'r_1 = \\sqrt{(R_E+h_t)^2 + (R_E+h_v)^2 - 2(R_E+h_t)(R_E+h_v)\\cos\\psi}',
        description: 'Single-hop slant distance with Earth radius R_E = 6371 km and half-hop angle ψ = d / (2R_E).',
      },
      {
        label: 'D-Layer Absorption (Inverse Square)',
        latex: 'L_D(\\text{dB}) \\approx \\frac{A_0 \\sec(\\theta_i)}{f_{\\text{MHz}}^2}',
        description: 'Daytime ionospheric D-layer strongly attenuates lower HF bands; night reduces A_0 sharply.',
      },
      {
        label: 'Skywave Propagation Delay',
        latex: '\\tau_{\\text{sky}} = \\frac{d_{\\text{sky}}}{c}',
        description: 'Longer than ground-wave delay because the wave climbs to virtual height h_v.',
      },
    ],
    resultsAnalysis:
      'Compare three paths at the same distance: (1) direct ground wave, (2) realistic skywave with D-layer absorption and MUF cutoff, and (3) idealized lossless reflection. Identify the optimal working frequency (OWF ≈ 0.85 × MUF).',
    studentQuestions: [
      'Why do international HF broadcasters switch to lower frequencies at night?',
      'What physically happens to the ray when f_c exceeds f_MUF?',
      'How does raising the virtual reflection height affect both delay τ and incidence angle θ_i?',
    ],
    sandboxTemplate: {
      id: 'prop-exp-iono',
      title: 'Ionospheric Reflection & Skywave Propagation',
      category: 'analog',
      difficulty: 'Intermediate',
      objective: 'Pass a modulated HF signal through the simplified Ionospheric Skywave channel and observe MUF & D-layer absorption.',
      theory: 'Oblique reflection succeeds while f_c ≤ f_oF2 sec(θ_i). Above MUF, waves penetrate (skip zone).',
      problemStatement: 'Wire Sine → Modulator → Ionospheric Skywave Channel → Demodulator → Outputs. Test crossing the MUF threshold.',
      givenParams: [
        { label: 'f_c', value: '7.2 MHz' },
        { label: 'Distance', value: '950 km' },
        { label: 'Virtual Height', value: '310 km' },
        { label: 'Condition', value: 'Moderate / Day' },
      ],
      expectedBehavior: 'Signal arrives delayed and attenuated below MUF; collapses sharply once f_c > MUF.',
      observationsToMake: 'Record delay, D-layer absorption, and received power at 4 MHz, 7 MHz, and 20 MHz.',
      requiredComponents: ['Sine Wave', 'AM Modulator', 'Ionospheric Skywave Channel', 'AM Demodulator', 'Time-Domain Output'],
      recommendedBlockKinds: ['sine', 'am-mod', 'ionospheric-channel', 'am-demod', 'time-output', 'freq-output'],
      constructionInstructions: [
        'Wire Sine → AM Modulator → Ionospheric Skywave Channel.',
        'Add an AM Demodulator and Time-Domain Output after the channel.',
        'Inspect the channel wire while sweeping f_c from 3 MHz to 25 MHz.',
      ],
      testingProcedure: [
        'Observe strong D-layer loss at 3.5 MHz daytime vs nighttime.',
        'Note peak reception near 0.85 × MUF.',
        'Raise f_c above MUF to trigger skip-zone penetration loss.',
      ],
      resultsGuide: 'Compare the Sandbox waveform drop above MUF with the curved-Earth interactive plot in Study Mode.',
      conclusion: 'Ionospheric skywave enables beyond-horizon HF links when operating below MUF and high enough to minimize D-layer loss.',
      hints: ['Find "Ionospheric Skywave" inside the Communication Channel library.'],
      referenceKind: 'am',
      referenceFreqHz: 1000,
      referenceAmpV: 1,
      starterNodes: [
        makeStarter('st-sine', 'sine', 'Voice Test Tone', 80, 170, { amplitude: 1, frequency: 1000 }),
        makeStarter('st-am', 'am-mod', 'HF AM Transmitter', 320, 170, { modIndex: 0.8, carrierAmplitude: 1, carrierFrequency: 15000 }),
        makeStarter('st-iono', 'ionospheric-channel', 'Ionospheric Channel', 570, 170, { carrierFreqMHz: 7.2, rxDistanceKm: 950, virtualHeightKm: 310 }),
      ],
      starterWires: [],
    },
  },
  {
    id: 'prop-multipath-2d',
    number: 3,
    title: '2D Multipath Reflection',
    shortTitle: '2D Multipath Reflection',
    difficulty: 'Intermediate',
    channelModel: 'multipath-2d',
    objective:
      'Model direct, ground-reflected, and building-reflected propagation rays in a 2D environment, and evaluate the coherent complex sum of all arriving paths.',
    theory:
      'Real wireless channels rarely contain a single line-of-sight path. Electromagnetic waves bounce off the ground and nearby buildings, producing multiple copies of the transmitted signal with distinct lengths d_k, propagation delays τ_k = d_k/c, attenuations α_k, reflection coefficients Γ_k, and RF carrier phases φ_k = −2πf_c τ_k + ∠Γ_k. At the receiver antenna, these rays add coherently as phasors.',
    givenParams: [
      { label: 'Carrier Frequency (f_c)', value: '900 MHz (λ = 0.333 m)' },
      { label: 'TX Position', value: '(65 m, 88 m)' },
      { label: 'RX Position', value: '(490 m, 74 m)' },
      { label: 'Ground Reflection', value: 'Dry Soil (|Γ| = 0.72)' },
      { label: 'Obstacles', value: '2 reflecting buildings (movable)' },
    ],
    constructionTask: [
      'Use the interactive 2D diagram above to drag TX, RX, or buildings and add/remove reflectors.',
      'In the Sandbox, connect Sine (or BPSK) → Modulator → 2D Multipath Channel → Demodulator → Outputs.',
      'Adjust reflector count, ground reflection coefficient, and carrier frequency to observe coherent interference.',
    ],
    expectedObservations: [
      'Adding a reflecting building introduces new ray paths (roof/wall/edge) and updates total RMS delay spread τ_rms.',
      'Moving RX horizontally by a small fraction of a meter rotates relative phases φ_k and swings received power between peaks and nulls.',
      'Blocking the direct LOS ray with an obstacle severely attenuates the direct path and shifts dominance to reflected rays.',
    ],
    equations: [
      {
        label: 'Coherent Multipath Superposition',
        latex: 'r(t) = \\sum_{k=1}^{N} \\alpha_k \\,\\Gamma_k\\, s(t - \\tau_k)',
        description: 'Total received signal is the phase-coherent sum of all N arriving rays.',
      },
      {
        label: 'RF Carrier Phase Shift',
        latex: '\\phi_k = -\\frac{2\\pi f_c d_k}{c} + \\angle\\Gamma_k',
        description: 'Small changes in path length Δd = λ/2 produce a 180° phase flip (destructive cancellation).',
      },
      {
        label: 'Fresnel Reflection Coefficient (Normal)',
        latex: '\\Gamma = \\frac{Z_2 - Z_1}{Z_2 + Z_1}, \\qquad |\\Gamma| \\in [0, 1]',
        description: 'Determines reflected amplitude fraction and phase inversion (typically π on denser media).',
      },
      {
        label: 'RMS Delay Spread',
        latex: '\\tau_{\\text{rms}} = \\sqrt{\\frac{\\sum_k P_k (\\tau_k - \\bar{\\tau})^2}{\\sum_k P_k}}',
        description: 'Quantifies time dispersion that governs inter-symbol interference (ISI).',
      },
    ],
    resultsAnalysis:
      'Compare coherent power P_coh (from complex phasor addition) against non-coherent power ΣP_k. Notice that coherent power can exceed non-coherent power during constructive alignment or fall far below during destructive cancellation.',
    studentQuestions: [
      'How much extra path length Δd causes two equal-amplitude rays at 900 MHz to cancel completely?',
      'Why does a metal building cause deeper interference nulls than dry soil?',
      'How does RMS delay spread relate to coherence bandwidth B_c ≈ 1/(5τ_rms)?',
    ],
    sandboxTemplate: {
      id: 'prop-exp-mp2d',
      title: '2D Multipath Reflection Channel',
      category: 'analog',
      difficulty: 'Intermediate',
      objective: 'Transmit a modulated wave through a coherent 2D multipath channel and compare against Ideal bypass.',
      theory: 'r(t) = Σ α_k Γ_k s(t − τ_k). Reflected paths combine coherently in amplitude and phase.',
      problemStatement: 'Wire Sine → AM Modulator → 2D Multipath Channel → AM Demodulator → Time & Frequency Outputs.',
      givenParams: [
        { label: 'f_c', value: '900 MHz' },
        { label: 'RX X', value: '490 m (drag/vary)' },
        { label: 'Ground |Γ|', value: '0.55' },
        { label: 'Max Reflections', value: '2' },
      ],
      expectedBehavior: 'Shifting RX position or frequency alters received amplitude sharply via constructive/destructive phasor summing.',
      observationsToMake: 'Compare coherent gain/fade (dB) at three distinct RX positions spaced by ~0.16 m (λ/2).',
      requiredComponents: ['Sine Wave', 'AM Modulator', '2D Multipath Channel', 'AM Demodulator', 'Time-Domain Output'],
      recommendedBlockKinds: ['sine', 'am-mod', 'multipath-2d-channel', 'am-demod', 'time-output', 'freq-output'],
      constructionInstructions: [
        'Wire Sine → AM Modulator → 2D Multipath Channel.',
        'Add AM Demodulator and both Time & Frequency Outputs.',
        'Adjust RX X Position in fine steps and watch the received signal swing up and down.',
      ],
      testingProcedure: [
        'Set Max Reflections = 0 (direct LOS only) as baseline.',
        'Set Max Reflections = 1 and 2 to introduce ground and building bounces.',
        'Compare received amplitude and spectral ripple.',
      ],
      resultsGuide: 'Document constructive (+dB) vs. destructive (−dB) fades as RX moves across λ/2 intervals.',
      conclusion: 'Multipath interference depends critically on exact RF phase relationships between direct and reflected rays.',
      hints: ['Add the "2D Multipath Channel" block from Communication Channel.'],
      referenceKind: 'am',
      referenceFreqHz: 1000,
      referenceAmpV: 1,
      starterNodes: [
        makeStarter('st-sine', 'sine', 'Baseband Message', 80, 170, { amplitude: 1, frequency: 1000 }),
        makeStarter('st-am', 'am-mod', 'RF Modulator', 320, 170, { modIndex: 0.8, carrierAmplitude: 1, carrierFrequency: 15000 }),
        makeStarter('st-mp', 'multipath-2d-channel', '2D Multipath Ch', 570, 170, { carrierFreqMHz: 900, rxX: 490, groundRefl: 0.55, maxReflections: 2 }),
      ],
      starterWires: [],
    },
  },
  {
    id: 'prop-fading',
    number: 4,
    title: 'Multipath Fading Simulation',
    shortTitle: 'Multipath Fading',
    difficulty: 'Advanced',
    channelModel: 'rayleigh',
    objective:
      'Observe constructive and destructive interference as the receiver moves through space, and contrast deterministic geometric multipath against statistical Rayleigh (NLOS) and Rician (LOS + K-factor) fading models.',
    theory:
      'Deterministic ray-tracing computes exact phase-coherent interference for known geometry. When dozens of unresolvable scatterers exist (urban canyons, indoors), engineers model the received envelope statistically: Rayleigh fading applies when no dominant LOS path exists (K = 0), producing deep fades exceeding 20–30 dB; Rician fading applies when a strong LOS component dominates over scatter (K > 0), flattening the envelope and narrowing fade depth.',
    givenParams: [
      { label: 'Carrier Frequency (f_c)', value: '900 MHz' },
      { label: 'Rician K-Factor', value: '6 dB (adjustable −6 to +20 dB)' },
      { label: 'Spatial Sweep Span', value: '2.0 m (~6λ at 900 MHz)' },
      { label: 'Doppler Spread (f_d)', value: '12 Hz' },
    ],
    constructionTask: [
      'Move the RX position slider inside the Multipath Fading lab to sweep across several wavelengths.',
      'In the Sandbox, test both Rayleigh Fading Channel and Rician Fading Channel blocks in series with a Modulator and Demodulator.',
      'Increase the Rician K-factor and observe how the envelope stabilizes toward a constant-amplitude LOS link.',
    ],
    expectedObservations: [
      'Spatial sweep displays periodic peaks (~+3 to +6 dB) and sharp nulls spaced approximately every λ/2.',
      'Rayleigh fading envelope shows much deeper nulls than Rician fading with high K-factor.',
      'Higher K-factor shifts the Rician PDF peak rightward and narrows its variance around the LOS amplitude.',
    ],
    equations: [
      {
        label: 'Constructive / Destructive Phase Condition',
        latex: '\\Delta\\phi = \\begin{cases} 2m\\pi & \\text{Constructive} \\\\ (2m+1)\\pi & \\text{Destructive} \\end{cases}',
        description: 'Relative phase alignment between dominant and reflected paths.',
      },
      {
        label: 'Rayleigh Fading PDF (NLOS)',
        latex: 'p_R(r) = \\frac{r}{\\sigma^2}\\exp\\!\\left(-\\frac{r^2}{2\\sigma^2}\\right), \\quad r \\ge 0',
        description: 'Envelope distribution of two independent zero-mean Gaussian quadrature scatter components.',
      },
      {
        label: 'Rician Fading PDF (LOS + Scatter)',
        latex: 'p_R(r) = \\frac{r}{\\sigma^2}\\exp\\!\\left(-\\frac{r^2 + A^2}{2\\sigma^2}\\right) I_0\\!\\left(\\frac{rA}{\\sigma^2}\\right)',
        description: 'Generalizes Rayleigh with dominant LOS amplitude A and K = A² / (2σ²).',
      },
      {
        label: 'Rician K-Factor',
        latex: 'K = \\frac{P_{\\text{LOS}}}{P_{\\text{scatter}}}, \\qquad K_{\\text{dB}} = 10\\log_{10}(K)',
        description: 'As K → 0 Rician becomes Rayleigh; as K → ∞ fading vanishes toward AWGN.',
      },
    ],
    resultsAnalysis:
      'Contrast the deterministic RX sweep curve (periodic interference governed by exact obstacle geometry) with the statistical Rayleigh and Rician time-domain envelopes (modeled from sum-of-sinusoids Doppler scatter).',
    studentQuestions: [
      'Why does Rayleigh fading cause deeper outages than Rician fading at the same average SNR?',
      'In a real mobile network, what physical environment approximates K = 0 dB vs. K = 12 dB?',
      'How does increasing carrier frequency affect the physical spacing between fading nulls?',
    ],
    sandboxTemplate: {
      id: 'prop-exp-fading',
      title: 'Multipath Fading: Rayleigh vs Rician',
      category: 'digital',
      difficulty: 'Advanced',
      objective: 'Compare Rayleigh (NLOS) and Rician (LOS) fading envelopes applied to a real modulated signal.',
      theory: 'Rayleigh has K=0 (deep NLOS fades). Rician adds a dominant LOS path controlled by K-factor (dB).',
      problemStatement: 'Connect Source → Modulator → Rayleigh or Rician Fading Channel → Demodulator → Time-Domain Output.',
      givenParams: [
        { label: 'Mode', value: 'Rayleigh (NLOS) / Rician (LOS)' },
        { label: 'K-Factor', value: '6 dB (for Rician)' },
        { label: 'Doppler Spread', value: '12 Hz' },
      ],
      expectedBehavior: 'Rayleigh yields severe envelope troughs; Rician with high K maintains a steady carrier amplitude.',
      observationsToMake: 'Compare fade depth (dB) and demodulated distortion between Rayleigh and Rician (K = 12 dB).',
      requiredComponents: ['Sine Wave', 'AM Modulator', 'Rayleigh Fading Channel', 'Rician Fading Channel', 'Time-Domain Output'],
      recommendedBlockKinds: ['sine', 'am-mod', 'rayleigh-channel', 'rician-channel', 'am-demod', 'time-output'],
      constructionInstructions: [
        'Wire Sine → AM Modulator → Rayleigh Fading Channel → Time-Domain Output.',
        'Swap or add a parallel Rician Fading Channel block to compare envelopes.',
        'Sweep Rician K-factor from −5 dB to +18 dB.',
      ],
      testingProcedure: [
        'Measure deep fade trough on Rayleigh output.',
        'Compare against Rician output at K = 0 dB, 6 dB, and 15 dB.',
      ],
      resultsGuide: 'Explain how increasing LOS dominance reduces fading depth and improves receiver SNR margin.',
      conclusion: 'Statistical fading models characterize random multipath environments where individual rays cannot be resolved.',
      hints: ['Use both "Rayleigh Fading" and "Rician Fading" blocks from Communication Channel.'],
      referenceKind: 'am',
      referenceFreqHz: 1000,
      referenceAmpV: 1,
      starterNodes: [
        makeStarter('st-sine', 'sine', 'Test Signal', 80, 170, { amplitude: 1, frequency: 1000 }),
        makeStarter('st-am', 'am-mod', 'AM Modulator', 320, 170, { modIndex: 0.7, carrierAmplitude: 1, carrierFrequency: 15000 }),
        makeStarter('st-ray', 'rayleigh-channel', 'Rayleigh Channel', 570, 110, { dopplerHz: 18, snrDb: 22 }),
        makeStarter('st-ric', 'rician-channel', 'Rician Channel', 570, 250, { kFactorDb: 8, dopplerHz: 18, snrDb: 22 }),
      ],
      starterWires: [],
    },
  },
  {
    id: 'prop-compare',
    number: 5,
    title: 'Compare Ideal, Free-Space, and Multipath Channels',
    shortTitle: 'Channel Comparison',
    difficulty: 'Intermediate',
    channelModel: 'ideal',
    objective:
      'Perform a controlled side-by-side comparison of Ideal, Free-Space Path Loss, Ionospheric Skywave, 2D Multipath, and Fading channels driven by the exact same transmitted waveform.',
    theory:
      'Real-world wireless engineering requires choosing the right propagation abstraction. An Ideal channel isolates modulator/demodulator correctness; Free-Space quantifies baseline geometric spreading; Ionospheric adds curved-Earth refraction, MUF, and absorption; 2D Multipath reveals coherent interference and delay spread; and statistical fading models rapid mobility envelopes.',
    givenParams: [
      { label: 'Input Signal', value: 'Active Transmitter Output s_TX(t)' },
      { label: 'Compared Channels', value: 'Ideal, FSPL, Ionospheric, 2D Multipath, Rayleigh, Rician' },
      { label: 'Metrics', value: 'P_r (dBm), Loss (dB), Fade Depth, τ_rms, Spectrum' },
    ],
    constructionTask: [
      'Use the real-time comparison dashboard above to inspect the same transmitted signal across all propagation models simultaneously.',
      'In the Sandbox, branch a single Modulator output into at least three different channel blocks and compare their outputs on separate Time-Domain probes.',
    ],
    expectedObservations: [
      'Ideal preserves exact amplitude, phase, and clean spectrum (0 dB loss).',
      'Free-Space reduces amplitude uniformly with distance without spectral ripple.',
      '2D Multipath introduces interference gain/nulls and slight frequency selectivity.',
      'Rayleigh / Rician modulate the envelope in time, broadening spectral skirts via Doppler spread.',
    ],
    equations: [
      {
        label: 'Ideal Channel',
        latex: 'r(t) = s_{\\text{TX}}(t), \\qquad L = 0\\,\\text{dB}, \\quad n(t) = 0',
        description: 'Baseline reference with zero loss, noise, delay, or distortion.',
      },
      {
        label: 'Link Margin',
        latex: 'M(\\text{dB}) = P_r(\\text{dBm}) - S_{\\text{rx}}(\\text{dBm})',
        description: 'Extra power safety buffer required to absorb multipath fading outages.',
      },
      {
        label: 'Path Loss Comparison',
        latex: 'L_{\\text{total}} = L_{\\text{FSPL}} + L_{\\text{abs}} + L_{\\text{fade}}',
        description: 'Total attenuation combines spreading, atmospheric/ionospheric loss, and fading margin.',
      },
    ],
    resultsAnalysis:
      'Summarize each model’s received power, total loss, fading depth, and RMS delay spread in a table and save the snapshot directly to your Learning Notes.',
    studentQuestions: [
      'Which channel model is best for debugging an AM demodulator before adding real-world impairments?',
      'Why must link budgets include a fade margin above free-space path loss in urban environments?',
      'Which model predicts Doppler spectral broadening of a stationary pure tone?',
    ],
    sandboxTemplate: {
      id: 'prop-exp-compare',
      title: 'Compare Ideal, FSPL & Multipath Channels',
      category: 'analog',
      difficulty: 'Intermediate',
      objective: 'Split one transmitted waveform across Ideal, FSPL, and 2D Multipath channels to compare side-by-side.',
      theory: 'Comparing identical inputs across different channel models isolates spreading loss, phase interference, and fading.',
      problemStatement: 'Wire one AM Modulator into three parallel channels: Ideal/AWGN (bypass on), FSPL, and 2D Multipath. Probe each output.',
      givenParams: [
        { label: 'Carrier', value: '900 MHz (FSPL & Multipath)' },
        { label: 'Distance', value: '2 km' },
        { label: 'TX Power', value: '20 dBm' },
      ],
      expectedBehavior: 'Each channel produces a distinct amplitude/envelope from the exact same transmitted waveform.',
      observationsToMake: 'Record peak voltage, RMS voltage, and spectral differences across all three outputs.',
      requiredComponents: ['Sine Wave', 'AM Modulator', 'AWGN Channel', 'FSPL Channel', '2D Multipath Channel', 'Time-Domain Output'],
      recommendedBlockKinds: ['sine', 'am-mod', 'awgn-channel', 'fspl-channel', 'multipath-2d-channel', 'time-output'],
      constructionInstructions: [
        'Wire Sine → AM Modulator.',
        'Branch the AM Modulator output to all three channel blocks.',
        'Connect each channel output to its own Time-Domain Output block.',
      ],
      testingProcedure: [
        'Ensure Ideal Channel is ON on the reference AWGN block.',
        'Compare peak/RMS and envelope shape across all three outputs.',
        'Export CSV or save observations to Learning Notes.',
      ],
      resultsGuide: 'Tabulate voltage, dB loss relative to Ideal, and distortion characteristics.',
      conclusion: 'Ideal, Free-Space, and Multipath channels represent progressively more realistic wireless transmission models.',
      hints: ['One output port can wire to multiple channel inputs simultaneously in the Sandbox.'],
      referenceKind: 'am',
      referenceFreqHz: 1000,
      referenceAmpV: 1,
      starterNodes: [
        makeStarter('st-sine', 'sine', 'Source Signal', 60, 210, { amplitude: 1, frequency: 1000 }),
        makeStarter('st-am', 'am-mod', 'Shared AM TX', 280, 210, { modIndex: 0.8, carrierAmplitude: 1, carrierFrequency: 15000 }),
        makeStarter('st-ideal', 'awgn-channel', 'Ideal Reference', 540, 80, { idealChannel: true, noiseEnabled: false }),
        makeStarter('st-fspl', 'fspl-channel', 'FSPL Channel', 540, 210, { distanceKm: 2, carrierFreqMHz: 900 }),
        makeStarter('st-mp', 'multipath-2d-channel', '2D Multipath Ch', 540, 340, { carrierFreqMHz: 900, rxX: 490 }),
      ],
      starterWires: [],
    },
  },
];
