export type NoteCategory =
  | 'Theory'
  | 'Experiment'
  | 'Mathematical Derivation'
  | 'Signal Observation'
  | 'Important Results'
  | 'Personal Notes';

export const NOTE_CATEGORIES: NoteCategory[] = [
  'Theory',
  'Experiment',
  'Mathematical Derivation',
  'Signal Observation',
  'Important Results',
  'Personal Notes',
];

export interface NoteAttachment {
  id: string;
  label: string;
  dataUrl: string; // PNG snapshot
  kind: 'waveform' | 'spectrum' | 'diagram' | 'spatial-fft' | 'constellation';
}

export interface StructuredNote {
  id: string;
  title: string;
  category: NoteCategory;
  body: string;
  equations: string[]; // LaTeX expressions rendered via KaTeX
  parameters: Record<string, string | number>;
  observations: string;
  results: string;
  references: string[];
  attachments: NoteAttachment[];
  interactiveSource?: {
    module: string;
    signalLabel: string;
    interactionSummary: string;
  };
  createdAt: string;
  updatedAt: string;
}

const STORAGE_KEY = 'comm_sys_structured_notes_v1';

export function loadStructuredNotes(): StructuredNote[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STARTER_NOTES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_STARTER_NOTES;
  } catch {
    return DEFAULT_STARTER_NOTES;
  }
}

export function saveStructuredNotes(notes: StructuredNote[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore quota errors gracefully
  }
}

export const DEFAULT_STARTER_NOTES: StructuredNote[] = [
  {
    id: 'note-am-power',
    title: 'AM Carrier Power Efficiency & Overmodulation',
    category: 'Theory',
    body: 'Standard double-sideband large-carrier AM transmits both carrier power and two identical sidebands. Increasing modulation index μ improves efficiency up to 33.3% at μ = 1.0, beyond which envelope inversion causes distortion in non-coherent diode detectors.',
    equations: [
      's_{\\text{AM}}(t) = A_c\\bigl[1 + \\mu m(t)\\bigr]\\cos(2\\pi f_c t)',
      '\\eta = \\frac{\\mu^2}{2 + \\mu^2} \\times 100\\%',
    ],
    parameters: {
      Modulation: 'AM',
      'Modulation Index μ': 0.8,
      'Carrier f_c': '150 Hz',
    },
    observations: 'Envelope matches m(t) smoothly for μ ≤ 1.0; phase reversals appear whenever 1 + μ m(t) < 0.',
    results: 'At μ = 0.8, power efficiency η ≈ 24.2% (carrier holds 75.8% of total power).',
    references: ['Communication Systems — AM & DSB-SC Course Dossier', 'NotebookLM: AM Modulator'],
    attachments: [],
    createdAt: new Date('2026-01-10T09:00:00Z').toISOString(),
    updatedAt: new Date('2026-01-10T09:00:00Z').toISOString(),
  },
  {
    id: 'note-sampling-nyquist',
    title: 'Sampling Theorem & Quantization SQNR',
    category: 'Mathematical Derivation',
    body: 'To recover a band-limited continuous signal without aliasing, the sampling rate f_s must exceed twice the highest message frequency f_max. Uniform quantization with n bits yields L = 2^n levels and ~6.02 dB SQNR improvement per added bit.',
    equations: [
      'f_s > 2 f_{\\max}, \\qquad T_s = \\frac{1}{f_s}',
      'L = 2^n, \\qquad \\Delta = \\frac{V_{\\max} - V_{\\min}}{L}',
      '\\text{SQNR}_{\\text{dB}} \\approx 6.02\\,n + 1.76',
    ],
    parameters: {
      'Resolution n': '4 bits',
      'Levels L': 16,
    },
    observations: 'Reducing f_s below 2 f_max folds high-frequency energy back into baseband.',
    results: 'Mid-tread quantization keeps zero-input noise silent by placing a reconstruction level at 0 V.',
    references: ['Digital Communication Lab — Sampling & PCM'],
    attachments: [],
    createdAt: new Date('2026-01-12T10:30:00Z').toISOString(),
    updatedAt: new Date('2026-01-12T10:30:00Z').toISOString(),
  },
  {
    id: 'note-digital-mod-pdf',
    title: 'Digital Modulation Schemes: ASK, FSK, BPSK, DPSK, QPSK, QAM',
    category: 'Important Results',
    body: 'Phase-shift keying preserves constant envelope and outperforms ASK by ~3 dB (or 6 dB for BPSK vs OOK) in AWGN channels. DPSK eliminates coherent carrier recovery by encoding bits in phase transitions across a T_b delay. QPSK and M-QAM pack multiple bits per symbol for higher spectral efficiency.',
    equations: [
      '\\Phi_{\\text{BFSK}}(t) = m_0(t)\\cos(\\omega_{c0} t) + m_1(t)\\cos(\\omega_{c1} t)',
      '\\Phi_{\\text{BPSK}}(t) = \\pm A_c \\cos(\\omega_c t)',
      's_{\\text{QAM}}(t) = I(t)\\cos(\\omega_c t) - Q(t)\\sin(\\omega_c t)',
    ],
    parameters: {
      Schemes: 'ASK, FSK, BPSK, DPSK, QPSK, 16-QAM',
    },
    observations: 'At low SNR, constellation clusters spread radially and cross decision boundaries, raising BER/SER.',
    results: '16-QAM conveys 4 bits/symbol versus 1 bit/symbol for BPSK, requiring higher SNR for equivalent BER.',
    references: ['Digital Modulation Reference PDF (Pages 1–7)'],
    attachments: [],
    createdAt: new Date('2026-01-15T14:00:00Z').toISOString(),
    updatedAt: new Date('2026-01-15T14:00:00Z').toISOString(),
  },
];
