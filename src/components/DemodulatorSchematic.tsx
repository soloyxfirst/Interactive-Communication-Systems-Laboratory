import React, { useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { DemodulatorArchitecture } from '../dsp/types';
import type { SelectedCircuitNode } from './ModulatorSchematic';

interface DemodulatorSchematicProps {
  architecture: DemodulatorArchitecture;
  superhetEnabled: boolean;
  selectedSignalId: string;
  selectedCircuitNodeId?: string | null;
  isPlayingFlow?: boolean;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onSelectSignal: (signalId: string) => void;
  onSelectCircuitBlock?: (node: SelectedCircuitNode | null) => void;
}

interface DemodNode {
  id: string;
  title: string;
  subtitle?: string;
  desc: string;
  x: number;
  y: number;
  w: number;
  h: number;
  shape?: 'rect' | 'circle';
}

interface DemodWire {
  signalId: string;
  label: string;
  path: string;
  lx: number;
  ly: number;
}

interface DemodSpec {
  title: string;
  referenceNote: string;
  viewBox: string;
  nodes: DemodNode[];
  wires: DemodWire[];
  structuralPaths?: string[];
  annotations?: Array<{ x: number; y: number; text: string; pill?: boolean }>;
}

export function getDemodulatorSpec(arch: DemodulatorArchitecture): DemodSpec {
  if (arch === 'am-envelope') {
    return {
      title: 'AM Envelope Detector (Diode D + Parallel R-C Network)',
      referenceNote: 'Input r(t) → Half-Wave Diode D → Parallel R-C Tank → DC Block / LPF → m̂(t)',
      viewBox: '0 0 760 200',
      nodes: [
        { id: 'in', title: 'AM Input r(t)', desc: 'Conditioned passband AM signal.', x: 18, y: 66, w: 120, h: 52 },
        { id: 'diode', title: 'Diode D', subtitle: 'Half-Wave Rect.', desc: 'Conducts only on positive carrier peaks when r(t) > V_C.', x: 196, y: 66, w: 128, h: 52 },
        { id: 'rc', title: 'RC Tank (R || C)', subtitle: 'τ = R·C', desc: 'Charges rapidly on peaks and discharges slowly to trace envelope.', x: 382, y: 66, w: 142, h: 52 },
        { id: 'lpf', title: 'DC Block / LPF', desc: 'Removes carrier DC bias A_c leaving zero-mean m̂(t).', x: 582, y: 66, w: 136, h: 52 },
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r(t)', path: 'M 138 92 L 196 92', lx: 167, ly: 76 },
        { signalId: 'demod_diode', label: 'v_D(t)', path: 'M 324 92 L 382 92', lx: 353, ly: 76 },
        { signalId: 'demod_rc_env', label: 'v_RC(t)', path: 'M 524 92 L 582 92', lx: 553, ly: 76 },
        { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 718 92 L 752 92', lx: 735, ly: 76 },
      ],
    };
  }

  if (arch === 'am-square-law') {
    return {
      title: 'AM Square-Law Detector',
      referenceNote: 'AM wave r(t) → Square-Law Device y = r²(t) → Low-Pass Filter → m̂(t)',
      viewBox: '0 0 760 200',
      nodes: [
        { id: 'in', title: 'AM Wave r(t)', desc: 'Incoming AM signal.', x: 24, y: 66, w: 132, h: 52 },
        { id: 'sq', title: 'Square-Law Device', subtitle: 'y = r²(t)', desc: 'Nonlinear squaring creates baseband m(t) + 2f_c terms.', x: 222, y: 66, w: 158, h: 52 },
        { id: 'lpf', title: 'Low-Pass Filter', desc: 'Rejects 2f_c carrier harmonics and DC component.', x: 446, y: 66, w: 148, h: 52 },
        { id: 'out', title: 'Output m̂(t)', desc: 'Demodulated message signal.', x: 642, y: 66, w: 102, h: 52 },
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r(t)', path: 'M 156 92 L 222 92', lx: 189, ly: 76 },
        { signalId: 'demod_squared', label: 'r²(t)', path: 'M 380 92 L 446 92', lx: 413, ly: 76 },
        { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 594 92 L 642 92', lx: 618, ly: 76 },
      ],
    };
  }

  if (arch === 'am-synchronous' || arch === 'dsb-coherent' || arch === 'ssb-coherent' || arch === 'vsb-coherent') {
    return {
      title: 'Coherent / Synchronous Product Detector',
      referenceNote: 'r(t) × Local Oscillator cos(2πf_c t + φ) → Low-Pass Filter → ½m(t)cos(φ)',
      viewBox: '0 0 760 210',
      nodes: [
        { id: 'in', title: 'Incoming r(t)', desc: 'Received AM / DSB-SC / SSB signal.', x: 24, y: 48, w: 124, h: 50 },
        { id: 'prod', title: '×', subtitle: 'Product Mixer', desc: 'Multiplies r(t) by coherent local oscillator.', x: 224, y: 50, w: 46, h: 46, shape: 'circle' },
        { id: 'lo', title: 'Local Oscillator', subtitle: "V_c' cos(2πf_c t + φ)", desc: 'Synchronized carrier oscillator reflecting phase error φ.', x: 172, y: 142, w: 150, h: 48 },
        { id: 'lpf', title: 'Low-Pass Filter', subtitle: 'Cutoff W', desc: 'Eliminates sum frequency 2f_c leaving ½m(t)cos(φ).', x: 356, y: 48, w: 152, h: 50 },
        { id: 'out', title: 'Recovered m̂(t)', subtitle: 'v_o(t)', desc: 'Baseband demodulated output.', x: 576, y: 48, w: 148, h: 50 },
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r(t)', path: 'M 148 73 L 224 73', lx: 186, ly: 60 },
        { signalId: 'rx_lo', label: 'LO c(t)', path: 'M 247 142 L 247 96', lx: 278, ly: 120 },
        { signalId: 'demod_product', label: 'v(t)', path: 'M 270 73 L 356 73', lx: 313, ly: 60 },
        { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 508 73 L 576 73', lx: 542, ly: 60 },
      ],
    };
  }

  if (arch === 'dsb-costas') {
    return {
      title: 'Costas Loop Demodulator Block Diagram',
      referenceNote: 'Click wires or nodes to inspect I-arm u_I(t), Q-arm u_Q(t), Phase Error u_d(t), or Output m̂(t).',
      viewBox: '0 0 540 315',
      nodes: [
        { id: 'mi', title: '×', subtitle: 'I Mixer', desc: 'Upper product mixer driven by in-phase VCO reference.', x: 112, y: 36, w: 40, h: 40, shape: 'circle' },
        { id: 'lpfi', title: 'LPF', subtitle: '(In-phase)', desc: 'In-phase low-pass filter extracting demodulated baseband u_I(t).', x: 204, y: 32, w: 94, h: 48 },
        { id: 'vco', title: 'VCO', subtitle: 'Voltage Osc.', desc: 'Voltage Controlled Oscillator locked onto suppressed carrier phase.', x: 90, y: 130, w: 86, h: 48 },
        { id: 'lf', title: 'Loop Filter', subtitle: '(LPF)', desc: 'Integrates and smoothes phase discriminator output u_d(t) into VCO control u_f(t).', x: 222, y: 130, w: 88, h: 48 },
        { id: 'pd', title: '×', subtitle: 'Phase Disc.', desc: 'Phase Discriminator / Multiplier forming error product u_I(t)·u_Q(t).', x: 356, y: 134, w: 40, h: 40, shape: 'circle' },
        { id: 'ps90', title: '90° Phase', subtitle: 'Shifter', desc: 'Produces quadrature -90° VCO reference for the lower arm.', x: 90, y: 204, w: 86, h: 44 },
        { id: 'mq', title: '×', subtitle: 'Q Mixer', desc: 'Lower product mixer driven by quadrature -90° VCO reference.', x: 112, y: 264, w: 40, h: 40, shape: 'circle' },
        { id: 'lpfq', title: 'LPF', subtitle: '(Quadrature)', desc: 'Quadrature low-pass filter producing phase-error envelope u_Q(t).', x: 204, y: 260, w: 94, h: 48 },
      ],
      structuralPaths: [
        'M 132 130 L 132 76',
        'M 132 178 L 132 204',
        'M 132 248 L 132 264',
        'M 152 56 L 204 56',
        'M 152 284 L 204 284',
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r(t)', path: 'M 20 156 L 54 156 L 54 56 L 112 56', lx: 54, ly: 108 },
        { signalId: 'r_received', label: 'r(t) Q', path: 'M 54 156 L 54 284 L 112 284', lx: 54, ly: 228 },
        { signalId: 'costas_ui', label: 'u_I(t)', path: 'M 298 56 L 376 56 L 376 134', lx: 344, ly: 44 },
        { signalId: 'costas_uq', label: 'u_Q(t)', path: 'M 298 284 L 376 284 L 376 174', lx: 344, ly: 272 },
        { signalId: 'costas_ud', label: 'u_d(t)', path: 'M 356 154 L 310 154', lx: 333, ly: 140 },
        { signalId: 'costas_uf', label: 'u_f(t)', path: 'M 222 154 L 176 154', lx: 199, ly: 140 },
        { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 376 56 L 456 56', lx: 420, ly: 44 },
      ],
      annotations: [
        { x: 460, y: 36, text: 'Demodulated' },
        { x: 460, y: 49, text: 'Output' },
        { x: 460, y: 66, text: 'm̂(t)' },
        { x: 416, y: 144, text: 'Phase' },
        { x: 416, y: 156, text: 'Discriminator' },
        { x: 416, y: 168, text: '/ Multiplier' },
        { x: 182, y: 226, text: 'VCO Tuning', pill: true },
        { x: 196, y: 94, text: 'Click to Inspect Node', pill: true },
      ],
    };
  }

  if (arch === 'fm-zero-crossing') {
    return {
      title: 'FM Zero-Crossing Detector Architecture',
      referenceNote: 'Zero Crossing → Fixed-Width Pulse Generator → Low-Pass Filter → DC Block → m̂(t)',
      viewBox: '0 0 760 200',
      nodes: [
        { id: 'zc', title: 'Zero Crossing Det.', desc: 'Detects positive-going zero crossings of FM wave.', x: 24, y: 66, w: 146, h: 52 },
        { id: 'pg', title: 'Pulse Generator', desc: 'Emits fixed-width pulse per crossing; pulse density ∝ f_i(t).', x: 224, y: 66, w: 142, h: 52 },
        { id: 'lpf', title: 'Low-Pass Filter', desc: 'Averages pulse train into instantaneous frequency voltage.', x: 420, y: 66, w: 140, h: 52 },
        { id: 'dcb', title: 'DC Block', desc: 'Subtracts resting carrier frequency offset f_c.', x: 616, y: 66, w: 126, h: 52 },
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r_FM(t)', path: 'M 170 92 L 224 92', lx: 197, ly: 76 },
        { signalId: 'fm_zc_pulses', label: 'Pulses', path: 'M 366 92 L 420 92', lx: 393, ly: 76 },
        { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 560 92 L 616 92', lx: 588, ly: 76 },
      ],
    };
  }

  if (arch === 'fm-pll' || arch === 'pm-pll') {
    return {
      title: `Phase-Locked Loop (${arch === 'pm-pll' ? 'PM' : 'FM'}) Demodulator`,
      referenceNote: 'Phase Detector → Low-Pass Filter → DC Amplifier → Output m̂(t) & VCO Feedback',
      viewBox: '0 0 760 215',
      nodes: [
        { id: 'in', title: 'Input Signal', subtitle: 'f_i', desc: 'Incoming frequency/phase-modulated signal.', x: 18, y: 44, w: 106, h: 48 },
        { id: 'pd', title: 'Phase Detector', subtitle: 'V_e = f_i ± f_o', desc: 'Compares incoming phase against VCO phase.', x: 168, y: 44, w: 128, h: 48 },
        { id: 'lpf', title: 'Low Pass Filter', subtitle: 'V_f = f_i - f_o', desc: 'Rejects sum frequency leaving phase-error voltage.', x: 344, y: 44, w: 128, h: 48 },
        { id: 'amp', title: 'DC Amplifier', subtitle: 'V_d(t)', desc: 'Drives VCO frequency to track instantaneous f_i(t).', x: 520, y: 44, w: 126, h: 48 },
        { id: 'vco', title: 'VCO', subtitle: 'f_o Feedback', desc: 'Voltage-Controlled Oscillator locked onto input.', x: 344, y: 142, w: 128, h: 48 },
      ],
      structuralPaths: [
        'M 664 68 L 664 166 L 472 166',
        'M 344 166 L 232 166 L 232 92',
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'V_i', path: 'M 124 68 L 168 68', lx: 146, ly: 54 },
        { signalId: 'pll_pd', label: 'V_e(t)', path: 'M 296 68 L 344 68', lx: 320, ly: 54 },
        { signalId: 'pll_vd', label: 'V_d(t)', path: 'M 472 68 L 520 68', lx: 496, ly: 54 },
        { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 646 68 L 736 68', lx: 691, ly: 54 },
      ],
    };
  }

  if (arch.startsWith('fm-')) {
    const labelMap: Record<string, string> = {
      'fm-slope': 'Simple Slope Detector (FM-to-AM Tuned Tank + Envelope Detector)',
      'fm-balanced-slope': 'Balanced Slope Detector (Dual Tuned Tanks fr1/fr2 + Differential Envelopes)',
      'fm-foster-seeley': 'Foster-Seeley Phase Discriminator (Quadrature Coupling + Center-Tapped Tanks)',
      'fm-ratio': 'Ratio Detector (Opposing Diodes + Stabilizing Capacitor C₅)',
    };
    return {
      title: labelMap[arch] ?? 'FM Frequency Discriminator',
      referenceNote: 'Converts instantaneous Δf(t) into amplitude variation → Envelope Detection → m̂(t)',
      viewBox: '0 0 760 200',
      nodes: [
        { id: 'in', title: 'FM Signal r(t)', desc: 'Constant-envelope FM waveform.', x: 24, y: 66, w: 128, h: 52 },
        { id: 'conv', title: 'FM-to-AM Conv.', subtitle: arch.replace('fm-', '').toUpperCase(), desc: 'Tuned LC slope / quadrature phase network converts Δf to ΔA.', x: 214, y: 66, w: 164, h: 52 },
        { id: 'env', title: 'Envelope Detector', subtitle: 'D + RC Tank', desc: 'Extracts amplitude modulation proportional to instantaneous frequency.', x: 440, y: 66, w: 152, h: 52 },
        { id: 'out', title: 'Output m̂(t)', desc: 'Recovered baseband message.', x: 642, y: 66, w: 102, h: 52 },
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'FM r(t)', path: 'M 152 92 L 214 92', lx: 183, ly: 76 },
        { signalId: 'fm_to_am', label: 'AM(t)', path: 'M 378 92 L 440 92', lx: 409, ly: 76 },
        { signalId: 'demod_env', label: 'env(t)', path: 'M 592 92 L 642 92', lx: 617, ly: 76 },
      ],
    };
  }

  if (arch === 'digital-ask-demod') {
    return {
      title: 'Synchronous (Coherent) ASK Demodulator',
      referenceNote: 'ASK Signal m(t)cos(ω_c t) × cos(ω_c t) → LPF → Comparator → Message Signal',
      viewBox: '0 0 760 210',
      nodes: [
        { id: 'in', title: 'ASK Input', subtitle: 'm(t)cos(ω_c t)', desc: 'Received ASK passband signal.', x: 18, y: 50, w: 126, h: 50 },
        { id: 'det', title: '×', subtitle: 'Multiplier', desc: 'Multiplies ASK wave with synchronized carrier cos(ω_c t).', x: 210, y: 52, w: 46, h: 46, shape: 'circle' },
        { id: 'lo', title: 'Carrier Signal', subtitle: 'cos(ω_c t)', desc: 'Local coherent oscillator matched to transmitter f_c.', x: 158, y: 144, w: 150, h: 46 },
        { id: 'lpf', title: 'LPF', subtitle: 'Low-Pass Filter', desc: 'Removes 2ω_c double-frequency component leaving ½m(t).', x: 332, y: 50, w: 138, h: 50 },
        { id: 'cmp', title: 'Comparator', subtitle: 'Threshold', desc: 'Slices baseband amplitude to recover binary data.', x: 540, y: 50, w: 146, h: 50 },
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r_ASK', path: 'M 144 75 L 210 75', lx: 177, ly: 61 },
        { signalId: 'c_carrier', label: 'LO', path: 'M 233 144 L 233 98', lx: 256, ly: 122 },
        { signalId: 'demod_product', label: 'm·cos²', path: 'M 256 75 L 332 75', lx: 294, ly: 61 },
        { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 470 75 L 540 75', lx: 505, ly: 61 },
      ],
    };
  }

  if (arch === 'digital-fsk-demod') {
    return {
      title: 'Synchronous (Coherent) FSK Demodulator',
      referenceNote: 'Dual-Branch Correlator: Φ_BFSK × cos(ω_c0 t) & cos(ω_c1 t) → LPF → Comparator → m̂(t)',
      viewBox: '0 0 760 255',
      nodes: [
        { id: 'in', title: 'Φ_BFSK', subtitle: 'Rx Input', desc: 'Received binary frequency-shift keyed waveform r(t).', x: 16, y: 98, w: 96, h: 50 },
        { id: 'mix0', title: '×', subtitle: 'Space Mixer', desc: 'Correlates r(t) against space carrier cos(ω_c0 t).', x: 178, y: 36, w: 42, h: 42, shape: 'circle' },
        { id: 'lpf0', title: 'LPF', subtitle: 'Space Branch', desc: 'Extracts baseband envelope m₀(t) for logic 0 tone f_c0.', x: 274, y: 33, w: 118, h: 48 },
        { id: 'mix1', title: '×', subtitle: 'Mark Mixer', desc: 'Correlates r(t) against mark carrier cos(ω_c1 t).', x: 178, y: 168, w: 42, h: 42, shape: 'circle' },
        { id: 'lpf1', title: 'LPF', subtitle: 'Mark Branch', desc: 'Extracts baseband envelope m₁(t) for logic 1 tone f_c1.', x: 274, y: 165, w: 118, h: 48 },
        { id: 'cmp', title: 'Comparator', subtitle: 'm₁ > m₀ ?', desc: 'Compares mark vs. space energy at symbol boundary to output m̂(t).', x: 486, y: 98, w: 148, h: 50 },
      ],
      structuralPaths: [
        'M 112 123 L 146 123 L 146 57 L 178 57',
        'M 146 123 L 146 189 L 178 189',
        'M 199 116 L 199 78',
        'M 199 240 L 199 210',
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r(t)', path: 'M 112 123 L 146 123', lx: 129, ly: 108 },
        { signalId: 'fsk_m0_lpf', label: 'm₀(t)', path: 'M 392 57 L 560 57 L 560 98', lx: 468, ly: 43 },
        { signalId: 'fsk_m1_lpf', label: 'm₁(t)', path: 'M 392 189 L 560 189 L 560 148', lx: 468, ly: 175 },
        { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 634 123 L 736 123', lx: 685, ly: 108 },
      ],
      annotations: [
        { x: 207, y: 108, text: 'cos ω_c0 t' },
        { x: 207, y: 234, text: 'cos ω_c1 t' },
        { x: 226, y: 48, text: 'mix₀' },
        { x: 226, y: 180, text: 'mix₁' },
      ],
    };
  }

  if (arch === 'digital-bpsk-demod') {
    return {
      title: 'BPSK Demodulator (Coherent Detection)',
      referenceNote: 'BPSK Signal × Local Carrier → LPF → Comparator → Digital Data',
      viewBox: '0 0 760 210',
      nodes: [
        { id: 'in', title: 'BPSK Signal', subtitle: 'm(t)cos(ω_c t)', desc: 'Received binary phase-shift keyed waveform.', x: 18, y: 50, w: 128, h: 50 },
        { id: 'det', title: '×', subtitle: 'Multiplier', desc: 'Projects received signal onto recovered carrier phase.', x: 210, y: 52, w: 46, h: 46, shape: 'circle' },
        { id: 'lo', title: 'Carrier Signal', subtitle: 'cos(ω_c t + Δφ)', desc: 'Phase-coherent local oscillator reference.', x: 158, y: 144, w: 150, h: 46 },
        { id: 'lpf', title: 'LPF', subtitle: 'Low-Pass Filter', desc: 'Extracts signed bipolar NRZ message voltage.', x: 332, y: 50, w: 138, h: 50 },
        { id: 'cmp', title: 'Comparator', subtitle: 'Threshold 0 V', desc: 'Decodes +V → Logic 0, −V → Logic 1.', x: 540, y: 50, w: 150, h: 50 },
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r_BPSK', path: 'M 146 75 L 210 75', lx: 178, ly: 61 },
        { signalId: 'c_carrier', label: 'LO', path: 'M 233 144 L 233 98', lx: 256, ly: 122 },
        { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 470 75 L 540 75', lx: 505, ly: 61 },
      ],
    };
  }

  if (arch === 'digital-dpsk-demod') {
    return {
      title: 'DPSK Receiver (Differential Delayed Detector)',
      referenceNote: 'DPSK Signal → BPF → Multiply with T_b Delay → LPF → Comparator → Digital Data',
      viewBox: '0 0 760 215',
      nodes: [
        { id: 'in', title: 'DPSK Signal', desc: 'Received differentially phase-encoded carrier.', x: 16, y: 50, w: 112, h: 48 },
        { id: 'bpf', title: 'BPF', subtitle: 'Band-Pass', desc: 'Rejects out-of-band channel noise prior to self-mixing.', x: 164, y: 50, w: 96, h: 48 },
        { id: 'det', title: '×', subtitle: 'Correlator', desc: 'Multiplies r(t) by delayed copy r(t − T_b).', x: 318, y: 51, w: 46, h: 46, shape: 'circle' },
        { id: 'delay', title: 'Delay T_b', subtitle: '1 Bit Period', desc: 'Stores previous symbol waveform as phase reference.', x: 224, y: 144, w: 112, h: 46 },
        { id: 'lpf', title: 'LPF', subtitle: 'Low-Pass', desc: 'Filters 2f_c leaving phase-difference polarity.', x: 422, y: 50, w: 114, h: 48 },
        { id: 'cmp', title: 'Comparator', subtitle: 'Decision', desc: 'No phase flip → 0, 180° flip → 1.', x: 590, y: 50, w: 142, h: 48 },
      ],
      structuralPaths: [
        'M 288 74 L 288 122 L 280 122 L 280 144',
        'M 336 167 L 341 167 L 341 97',
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r(t)', path: 'M 128 74 L 164 74', lx: 146, ly: 60 },
        { signalId: 'demod_product', label: 'r·r(t−T)', path: 'M 364 74 L 422 74', lx: 393, ly: 60 },
        { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 536 74 L 590 74', lx: 563, ly: 60 },
      ],
    };
  }

  if (arch === 'digital-qpsk-demod') {
    return {
      title: 'QPSK Demodulator (I/Q Coherent + 2-Bit P/S)',
      referenceNote: 'QPSK Signal → BPSK-I & BPSK-Q (90° LO) → LPF → Square Wave Gen → Parallel-to-Serial',
      viewBox: '0 0 760 240',
      nodes: [
        { id: 'in', title: 'QPSK Signal', desc: 'Received quadrature phase-shift keyed signal.', x: 16, y: 94, w: 108, h: 50 },
        { id: 'pski', title: 'PSK-I', subtitle: 'I Mixer', desc: 'Correlates against in-phase local oscillator.', x: 184, y: 30, w: 108, h: 46 },
        { id: 'lpfi', title: 'LPF (I)', desc: 'Recovers odd-bit baseband stream.', x: 336, y: 30, w: 96, h: 46 },
        { id: 'lo', title: 'Local Osc.', subtitle: 'cos ω_c t', desc: 'Carrier recovery oscillator feeding I & Q arms.', x: 176, y: 97, w: 112, h: 44 },
        { id: 'ps90', title: '90° Phase', desc: 'Shifts LO by −90° for quadrature branch.', x: 312, y: 97, w: 96, h: 44 },
        { id: 'pskq', title: 'PSK-Q', subtitle: 'Q Mixer', desc: 'Correlates against quadrature −sin ω_c t LO.', x: 184, y: 164, w: 108, h: 46 },
        { id: 'lpfq', title: 'LPF (Q)', desc: 'Recovers even-bit baseband stream.', x: 336, y: 164, w: 96, h: 46 },
        { id: 'p2s', title: '2-Bit P/S', subtitle: 'Odd | Even', desc: 'Multiplexes sliced odd and even bits back to serial data.', x: 520, y: 94, w: 138, h: 50 },
      ],
      structuralPaths: [
        'M 124 119 L 154 119 L 154 53 L 184 53',
        'M 154 119 L 154 187 L 184 187',
        'M 232 97 L 232 76',
        'M 288 119 L 312 119',
        'M 360 141 L 360 156 L 238 156 L 238 164',
        'M 292 53 L 336 53',
        'M 292 187 L 336 187',
        'M 432 53 L 589 53 L 589 94',
        'M 432 187 L 589 187 L 589 144',
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r(t)', path: 'M 124 119 L 154 119', lx: 139, ly: 104 },
        { signalId: 'm_recovered', label: 'Data', path: 'M 658 119 L 738 119', lx: 698, ly: 104 },
      ],
    };
  }

  if (arch === 'digital-qam-demod') {
    return {
      title: 'QAM Demodulator (I/Q Mixers + LPF + ADC + P/S)',
      referenceNote: 'QAM Signal → Product Modulators (I/Q 90°) → LPF → ADC Decision Slicer → P/S Converter',
      viewBox: '0 0 760 240',
      nodes: [
        { id: 'in', title: 'QAM Signal', desc: 'Received M-QAM passband signal.', x: 14, y: 94, w: 104, h: 50 },
        { id: 'mi', title: 'Prod. Mod I', desc: 'In-phase carrier demodulation.', x: 168, y: 30, w: 112, h: 46 },
        { id: 'lpfi', title: 'LPF (I)', desc: 'Removes double-frequency terms from I branch.', x: 320, y: 30, w: 86, h: 46 },
        { id: 'adci', title: 'ADC (I)', desc: 'Maps analog I voltage to nearest Gray-coded bits.', x: 442, y: 30, w: 94, h: 46 },
        { id: 'lo', title: 'Local Osc.', subtitle: 'cos ω_c t', desc: 'Synchronized LO for I and 90°-shifted Q mixers.', x: 170, y: 97, w: 108, h: 44 },
        { id: 'ps90', title: '90° Phase', desc: 'Quadrature phase shifter.', x: 306, y: 97, w: 94, h: 44 },
        { id: 'mq', title: 'Prod. Mod Q', desc: 'Quadrature carrier demodulation.', x: 168, y: 164, w: 112, h: 46 },
        { id: 'lpfq', title: 'LPF (Q)', desc: 'Removes double-frequency terms from Q branch.', x: 320, y: 164, w: 86, h: 46 },
        { id: 'adcq', title: 'ADC (Q)', desc: 'Maps analog Q voltage to nearest Gray-coded bits.', x: 442, y: 164, w: 94, h: 46 },
        { id: 'p2s', title: 'P/S Conv.', subtitle: 'Bit Stream', desc: 'Combines I and Q parallel words into recovered serial data.', x: 576, y: 80, w: 106, h: 78 },
      ],
      structuralPaths: [
        'M 118 119 L 146 119 L 146 53 L 168 53',
        'M 146 119 L 146 187 L 168 187',
        'M 224 97 L 224 76',
        'M 278 119 L 306 119',
        'M 353 141 L 353 156 L 224 156 L 224 164',
        'M 280 53 L 320 53',
        'M 406 53 L 442 53',
        'M 536 53 L 576 96',
        'M 280 187 L 320 187',
        'M 406 187 L 442 187',
        'M 536 187 L 576 142',
      ],
      wires: [
        { signalId: 'rx_rf_amp', label: 'r(t)', path: 'M 118 119 L 146 119', lx: 132, ly: 104 },
        { signalId: 'm_recovered', label: 'Bits', path: 'M 682 119 L 742 119', lx: 712, ly: 104 },
      ],
    };
  }

  return {
    title: 'Coherent Digital Demodulator (Mixer → LPF → Comparator)',
    referenceNote: 'Extracts baseband symbol levels relative to local carrier and slices recovered digital data.',
    viewBox: '0 0 760 210',
    nodes: [
      { id: 'in', title: 'Received r(t)', desc: 'Conditioned passband digital signal.', x: 20, y: 50, w: 122, h: 50 },
      { id: 'det', title: '×', subtitle: 'Product Det.', desc: 'Multiplies r(t) by coherent local oscillator.', x: 208, y: 52, w: 46, h: 46, shape: 'circle' },
      { id: 'lo', title: 'Carrier Recovery', subtitle: 'cos(ω_c t + φ)', desc: 'Local carrier oscillator for coherent projection.', x: 156, y: 144, w: 150, h: 46 },
      { id: 'lpf', title: 'Baseband LPF', desc: 'Removes residual double-frequency carrier harmonics.', x: 330, y: 50, w: 144, h: 50 },
      { id: 'cmp', title: 'Comparator / P-S', desc: 'Slices baseband voltage into recovered binary bits.', x: 540, y: 50, w: 164, h: 50 },
    ],
    wires: [
      { signalId: 'rx_rf_amp', label: 'r(t)', path: 'M 142 75 L 208 75', lx: 175, ly: 62 },
      { signalId: 'c_carrier', label: 'LO', path: 'M 231 144 L 231 98', lx: 254, ly: 122 },
      { signalId: 'm_recovered', label: 'm̂(t)', path: 'M 254 75 L 330 75', lx: 292, ly: 62 },
      { signalId: 'm_recovered', label: 'Bits', path: 'M 474 75 L 540 75', lx: 507, ly: 62 },
    ],
  };
}

export const DemodulatorSchematic: React.FC<DemodulatorSchematicProps> = ({
  architecture,
  superhetEnabled,
  selectedSignalId,
  selectedCircuitNodeId,
  isPlayingFlow = false,
  isExpanded = false,
  onToggleExpand,
  onSelectSignal,
  onSelectCircuitBlock,
}) => {
  const spec = getDemodulatorSpec(architecture);
  const [internalSelectedNode, setInternalSelectedNode] = useState<DemodNode | null>(null);
  const activeNodeId =
    selectedCircuitNodeId !== undefined ? selectedCircuitNodeId : internalSelectedNode?.id ?? null;
  const activeNode = spec.nodes.find((n) => n.id === activeNodeId) ?? internalSelectedNode;

  const handleSelectNode = (node: DemodNode) => {
    setInternalSelectedNode(node);
    onSelectCircuitBlock?.({
      id: node.id,
      title: node.title,
      subtitle: node.subtitle,
      desc: node.desc,
    });
  };

  return (
    <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[14px] font-bold text-[#13253b]">{spec.title}</h3>
          <p className="text-xs text-slate-500">{spec.referenceNote}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-[11px] font-medium text-[#1d5bbf]">
            Click any circuit block or wire
          </span>
          {superhetEnabled && (
            <button
              type="button"
              onClick={() => onSelectSignal('rx_if_stage')}
              className={`px-2.5 py-1 rounded-lg border text-xs font-mono transition-colors ${
                selectedSignalId === 'rx_if_stage'
                  ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-semibold'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Inspect Superhet IF Stage
            </button>
          )}
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              aria-label={isExpanded ? 'Restore demodulator layout' : 'Expand demodulator schematic'}
              title={isExpanded ? 'Restore layout' : 'Expand circuit block diagram'}
              className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:text-[#163458] hover:bg-[#eef5ff] transition-colors"
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Crisp Light-Theme Engineering Diagram matching Pages 2-4 */}
      <div className="w-full overflow-x-auto bg-[#fafcfe] rounded-lg p-3 border border-slate-200">
        <svg viewBox={spec.viewBox} className="w-full h-auto select-none">
          <defs>
            <marker id="demod-arr-navy" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#163458" />
            </marker>
            <marker id="demod-arr-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d5bbf" />
            </marker>
          </defs>

          {spec.structuralPaths?.map((d, idx) => (
            <path
              key={`struct-${idx}`}
              d={d}
              fill="none"
              stroke="#163458"
              strokeWidth="1.7"
              markerEnd="url(#demod-arr-navy)"
            />
          ))}

          {spec.wires.map((w, i) => {
            const active = selectedSignalId === w.signalId;
            return (
              <g
                key={`${w.signalId}-${i}`}
                className="cursor-pointer"
                onClick={() => onSelectSignal(w.signalId)}
                role="button"
                tabIndex={0}
                aria-label={`Inspect ${w.label}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectSignal(w.signalId);
                  }
                }}
              >
                <path d={w.path} fill="none" stroke="transparent" strokeWidth="14" />
                <path
                  d={w.path}
                  fill="none"
                  stroke={active ? '#1d5bbf' : '#163458'}
                  strokeWidth={active ? '2.8' : '1.75'}
                  strokeDasharray={active && isPlayingFlow ? '7 4' : undefined}
                  markerEnd={active ? 'url(#demod-arr-active)' : 'url(#demod-arr-navy)'}
                />
                <rect
                  x={w.lx - 24}
                  y={w.ly - 9}
                  width="48"
                  height="16"
                  rx="4"
                  fill={active ? '#1d5bbf' : '#ffffff'}
                  stroke={active ? '#1d5bbf' : '#cbd5e1'}
                />
                <text
                  x={w.lx}
                  y={w.ly + 2}
                  textAnchor="middle"
                  fill={active ? '#ffffff' : '#163458'}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {w.label}
                </text>
              </g>
            );
          })}

          {spec.nodes.map((node) => {
            const isSel = activeNodeId === node.id;
            if (node.shape === 'circle') {
              const cx = node.x + node.w / 2;
              const cy = node.y + node.h / 2;
              return (
                <g
                  key={node.id}
                  className="cursor-pointer"
                  onClick={() => handleSelectNode(node)}
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect demodulator block ${node.title}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectNode(node);
                    }
                  }}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={node.w / 2}
                    fill={isSel ? '#eef5ff' : '#ffffff'}
                    stroke={isSel ? '#1d5bbf' : '#163458'}
                    strokeWidth={isSel ? '2.6' : '1.8'}
                  />
                  <text
                    x={cx}
                    y={cy + 4}
                    textAnchor="middle"
                    fill="#13253b"
                    fontSize="14"
                    fontWeight="700"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {node.title}
                  </text>
                </g>
              );
            }
            return (
              <g
                key={node.id}
                className="cursor-pointer"
                onClick={() => handleSelectNode(node)}
                role="button"
                tabIndex={0}
                aria-label={`Inspect demodulator block ${node.title}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelectNode(node);
                  }
                }}
              >
                <rect
                  x={node.x}
                  y={node.y}
                  width={node.w}
                  height={node.h}
                  rx="7"
                  fill={isSel ? '#eef5ff' : '#ffffff'}
                  stroke={isSel ? '#1d5bbf' : '#163458'}
                  strokeWidth={isSel ? '2.6' : '1.8'}
                />
                <text
                  x={node.x + node.w / 2}
                  y={node.y + (node.subtitle ? 20 : 30)}
                  textAnchor="middle"
                  fill="#13253b"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {node.title}
                </text>
                {node.subtitle && (
                  <text
                    x={node.x + node.w / 2}
                    y={node.y + 36}
                    textAnchor="middle"
                    fill="#475569"
                    fontSize="9"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {node.subtitle}
                  </text>
                )}
              </g>
            );
          })}

          {spec.annotations?.map((ann, idx) =>
            ann.pill ? (
              <g key={`ann-${idx}`}>
                <rect
                  x={ann.x}
                  y={ann.y - 11}
                  width={ann.text.length * 5.6 + 16}
                  height="18"
                  rx="9"
                  fill="#eef5ff"
                  stroke="#bfdbfe"
                />
                <text
                  x={ann.x + (ann.text.length * 5.6 + 16) / 2}
                  y={ann.y + 1}
                  textAnchor="middle"
                  fill="#1d5bbf"
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Sans, sans-serif"
                >
                  {ann.text}
                </text>
              </g>
            ) : (
              <text
                key={`ann-${idx}`}
                x={ann.x}
                y={ann.y}
                fill="#13253b"
                fontSize="10"
                fontWeight="700"
                fontFamily="IBM Plex Sans, sans-serif"
              >
                {ann.text}
              </text>
            )
          )}
        </svg>
      </div>

      {activeNode && (
        <div
          data-testid="demodulator-circuit-node-info"
          className="px-3 py-2 rounded-lg border border-blue-200 bg-[#eef5ff] text-xs text-slate-800 flex items-center justify-between gap-2"
        >
          <div>
            <span className="font-semibold text-[#163458]">{activeNode.title}: </span>
            <span>{activeNode.desc}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setInternalSelectedNode(null);
              onSelectCircuitBlock?.(null);
            }}
            className="text-[#1d5bbf] hover:underline font-semibold shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
};

