import React, { useState } from 'react';
import type { ModulatorArchitecture, ModulationType } from '../dsp/types';

export interface SelectedCircuitNode {
  id: string;
  title: string;
  subtitle?: string;
  desc: string;
}

interface ModulatorSchematicProps {
  modulationType: ModulationType;
  architecture: ModulatorArchitecture;
  selectedSignalId: string;
  selectedCircuitNodeId?: string | null;
  isPlayingFlow?: boolean;
  onSelectSignal: (signalId: string) => void;
  onSelectCircuitBlock?: (node: SelectedCircuitNode | null) => void;
  vertical?: boolean;
}

interface SchematicNode {
  id: string;
  title: string;
  subtitle?: string;
  desc: string;
  x: number;
  y: number;
  w: number;
  h: number;
  shape?: 'rect' | 'circle';
  badge?: string;
}

interface SchematicWire {
  signalId: string;
  label: string;
  path: string;
  lx: number;
  ly: number;
}

interface SchematicSpec {
  title: string;
  referenceNote: string;
  viewBox: string;
  nodes: SchematicNode[];
  wires: SchematicWire[];
  structuralPaths?: string[];
}

export function getModulatorSpec(modType: ModulationType, arch: ModulatorArchitecture): SchematicSpec {
  if (modType === 'DSB-SC' && arch === 'dsb-balanced') {
    // Vertical/branching layout matching Page 2 Bottom of layout_Untitled_document_2b593dc9.pdf
    return {
      title: 'Modulator Block Diagram (DSB-SC Generator)',
      referenceNote: 's(t) = s₁(t) - s₂(t) = A_c·m(t)·cos(2πf_c t) with suppressed carrier.',
      viewBox: '0 0 430 430',
      nodes: [
        {
          id: 'ps180',
          title: '180° Phase',
          subtitle: 'Shifter',
          desc: 'Inverts message polarity (-m(t)) or quadrature phase shift.',
          x: 145,
          y: 84,
          w: 112,
          h: 48,
        },
        {
          id: 'm1',
          title: 'AM Modulator',
          subtitle: 'M1',
          desc: 'Upper balanced AM modulator driven by +m(t) and carrier c(t).',
          x: 24,
          y: 174,
          w: 112,
          h: 48,
          badge: 'Click to Configure',
        },
        {
          id: 'm2',
          title: 'AM Modulator',
          subtitle: 'M2',
          desc: 'Lower balanced AM modulator driven by -m(t) and carrier c(t).',
          x: 266,
          y: 174,
          w: 112,
          h: 48,
          badge: 'Click to Configure',
        },
        {
          id: 'osc',
          title: 'Carrier',
          subtitle: 'Oscillator',
          desc: 'Generates unmodulated reference carrier c(t) = A_c cos(2πf_c t).',
          x: 145,
          y: 256,
          w: 112,
          h: 48,
        },
        {
          id: 'sum',
          title: 'Σ',
          subtitle: 'Combiner',
          desc: 'Subtracts s₂(t) from s₁(t) to cancel carrier component.',
          x: 177,
          y: 332,
          w: 48,
          h: 48,
          shape: 'circle',
        },
      ],
      structuralPaths: [
        'M 201 38 L 201 84',
        'M 201 58 L 80 58 L 80 174',
        'M 257 108 L 322 108 L 322 174',
        'M 145 280 L 110 280 L 110 222',
        'M 257 280 L 292 280 L 292 222',
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 201 16 L 201 58', lx: 234, ly: 32 },
        { signalId: 'c_carrier', label: 'c(t)', path: 'M 145 270 L 118 270', lx: 128, ly: 252 },
        { signalId: 'mod_s1', label: 's₁(t)', path: 'M 80 222 L 80 356 L 177 356', lx: 56, ly: 294 },
        { signalId: 'mod_s2', label: 's₂(t)', path: 'M 322 222 L 322 356 L 225 356', lx: 348, ly: 294 },
        { signalId: 's_mod', label: 's(t) DSB-SC', path: 'M 201 380 L 201 414', lx: 256, ly: 400 },
      ],
    };
  }

  if (modType === 'AM' && arch === 'am-square-law') {
    return {
      title: 'AM Square-Law Modulator (Nonlinear Device + Tuned BPF)',
      referenceNote: 'v_in(t) = m(t) + c(t) -> Square-Law a₁v + a₂v² -> Band-Pass Filter tuned to f_c.',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'msg', title: 'Message m(t)', desc: 'Baseband information source m(t).', x: 16, y: 50, w: 112, h: 48 },
        { id: 'sum', title: '+', subtitle: 'Summer', desc: 'Adds message m(t) and carrier c(t).', x: 168, y: 52, w: 44, h: 44, shape: 'circle' },
        { id: 'osc', title: 'Carrier Osc', subtitle: 'A_c cos(2πf_c t)', desc: 'Generates unmodulated carrier c(t).', x: 132, y: 142, w: 116, h: 46 },
        { id: 'nl', title: 'Square-Law', subtitle: 'a₁v + a₂v²', desc: 'Nonlinear device generating cross-term m·c.', x: 268, y: 50, w: 128, h: 48, badge: 'Click to Configure' },
        { id: 'bpf', title: 'Band-Pass Filter', subtitle: 'Tuned to f_c', desc: 'Rejects DC, baseband, and 2f_c harmonics.', x: 446, y: 50, w: 132, h: 48 },
        { id: 'out', title: 'AM Output', subtitle: 's_AM(t)', desc: 'Clean conventional AM signal.', x: 626, y: 50, w: 112, h: 48 },
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 128 74 L 168 74', lx: 148, ly: 63 },
        { signalId: 'c_carrier', label: 'c(t)', path: 'M 190 142 L 190 96', lx: 214, ly: 120 },
        { signalId: 'mod_vin', label: 'v_in(t)', path: 'M 212 74 L 268 74', lx: 240, ly: 63 },
        { signalId: 'mod_vnl', label: 'v_nl(t)', path: 'M 396 74 L 446 74', lx: 421, ly: 63 },
        { signalId: 's_mod', label: 's(t)', path: 'M 578 74 L 626 74', lx: 602, ly: 63 },
      ],
    };
  }

  if (modType === 'AM' && arch === 'am-switching') {
    return {
      title: 'AM Switching Modulator (Diode Switch + Tuned BPF)',
      referenceNote: 'Carrier polarity switches diode on/off at f_c; BPF isolates fundamental AM band.',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'msg', title: 'Message m(t)', desc: 'Baseband information signal.', x: 16, y: 50, w: 112, h: 48 },
        { id: 'sum', title: 'Σ', subtitle: 'Summer', desc: 'Forms V₁(t) = m(t) + A_c cos(2πf_c t).', x: 168, y: 52, w: 44, h: 44, shape: 'circle' },
        { id: 'osc', title: 'Carrier Osc', subtitle: 'A_c cos(2πf_c t)', desc: 'High-amplitude carrier driving diode switching.', x: 132, y: 142, w: 116, h: 46 },
        { id: 'sw', title: 'Switching Diode', subtitle: 'Half-Wave g_p(t)', desc: 'Conducts during positive carrier half-cycles.', x: 268, y: 50, w: 132, h: 48, badge: 'Click to Configure' },
        { id: 'bpf', title: 'Band-Pass Filter', subtitle: 'Tuned to f_c', desc: 'Passes f_c ± f_m and suppresses harmonics.', x: 448, y: 50, w: 130, h: 48 },
        { id: 'out', title: 'AM Output', subtitle: 's(t)', desc: 'Extracted AM waveform.', x: 626, y: 50, w: 112, h: 48 },
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 128 74 L 168 74', lx: 148, ly: 63 },
        { signalId: 'c_carrier', label: 'c(t)', path: 'M 190 142 L 190 96', lx: 214, ly: 120 },
        { signalId: 'mod_v1', label: 'V₁(t)', path: 'M 212 74 L 268 74', lx: 240, ly: 63 },
        { signalId: 'mod_v2', label: 'V₂(t)', path: 'M 400 74 L 448 74', lx: 424, ly: 63 },
        { signalId: 's_mod', label: 's(t)', path: 'M 578 74 L 626 74', lx: 602, ly: 63 },
      ],
    };
  }

  if (modType === 'AM' || modType === 'DSB-LC') {
    return {
      title:
        modType === 'DSB-LC'
          ? 'DSB-LC (Large Carrier) Modulator Block Diagram'
          : 'Amplitude Modulation (AM) Modulator Block Diagram',
      referenceNote: 's(t) = A_c [1 + μ m(t)] cos(2πf_c t) -> BPF -> RF Power Amplifier.',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'msg', title: 'Message Source', subtitle: 'm(t)', desc: 'Information source m(t).', x: 16, y: 50, w: 112, h: 48 },
        { id: 'sum', title: '+', subtitle: 'Mod Node', desc: 'Combines message envelope with carrier.', x: 164, y: 52, w: 44, h: 44, shape: 'circle' },
        { id: 'osc', title: 'Carrier Osc', subtitle: 'A_c cos(2πf_c t)', desc: 'Local carrier oscillator.', x: 128, y: 142, w: 116, h: 46 },
        { id: 'mod', title: 'AM Modulator', subtitle: '1 + μ m_n(t)', desc: 'Modulates carrier amplitude by μ.', x: 256, y: 50, w: 128, h: 48, badge: 'Click to Configure' },
        { id: 'bpf', title: 'Band-Pass Filter', subtitle: 'f_c ± f_m', desc: 'Shapes passband around f_c.', x: 428, y: 50, w: 126, h: 48 },
        { id: 'pa', title: 'RF Power Amp', subtitle: 'Antenna Tx', desc: 'Amplifies AM wave for channel transmission.', x: 598, y: 50, w: 130, h: 48 },
      ],
      structuralPaths: ['M 244 74 L 256 74'],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 128 74 L 164 74', lx: 146, ly: 63 },
        { signalId: 'c_carrier', label: 'c(t)', path: 'M 186 142 L 186 96', lx: 210, ly: 120 },
        { signalId: 's_mod', label: 's_AM(t)', path: 'M 384 74 L 428 74', lx: 406, ly: 63 },
        { signalId: 's_mod', label: 'BPF', path: 'M 554 74 L 598 74', lx: 576, ly: 63 },
        { signalId: 's_tx', label: 's_TX(t)', path: 'M 728 74 L 762 74', lx: 745, ly: 63 },
      ],
    };
  }

  if (modType === 'DSB-SC' && arch === 'dsb-ring') {
    return {
      title: 'DSB-SC Ring / Chopper Modulator (Diode Quad + Transformers)',
      referenceNote: 'Square wave w(t) alternates diode pairs D₁–D₂ / D₃–D₄; BPF removes odd harmonics.',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 't1', title: 'Transformer T₁', subtitle: 'Balanced In', desc: 'Couples baseband m(t) to diode bridge.', x: 18, y: 50, w: 116, h: 48 },
        { id: 'bridge', title: 'Diode Ring D₁–D₄', subtitle: 'Chopper Bridge', desc: 'Multiplies m(t) by bipolar square wave w(t).', x: 188, y: 50, w: 146, h: 48, badge: 'Click to Configure' },
        { id: 'sw', title: 'Square Wave w(t)', subtitle: 'f_c Switching', desc: 'Square-wave carrier switching bridge polarity.', x: 196, y: 142, w: 130, h: 44 },
        { id: 't2', title: 'Transformer T₂', subtitle: 'v_out(t)', desc: 'Outputs chopped DSB harmonics.', x: 386, y: 50, w: 120, h: 48 },
        { id: 'bpf', title: 'Bandpass Filter', subtitle: 'Tuned to f_c', desc: 'Removes odd carrier harmonics (3f_c, 5f_c...).', x: 558, y: 50, w: 130, h: 48 },
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 134 74 L 188 74', lx: 161, ly: 63 },
        { signalId: 'mod_sq_carrier', label: 'w(t)', path: 'M 261 142 L 261 98', lx: 282, ly: 120 },
        { signalId: 'mod_ring_vout', label: 'v_out', path: 'M 334 74 L 386 74', lx: 360, ly: 63 },
        { signalId: 's_mod', label: 's_out(t)', path: 'M 506 74 L 558 74', lx: 532, ly: 63 },
      ],
    };
  }

  if (modType === 'DSB-SC') {
    return {
      title: 'DSB-SC Non-Linear Balanced Modulator',
      referenceNote: 'Σ(+) & Σ(-) -> Square-Law NL Devices -> Difference Σ -> BPF (±ω_c).',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'msg', title: 'Message m(t)', desc: 'Baseband signal.', x: 16, y: 36, w: 106, h: 44 },
        { id: 'osc', title: 'Carrier cos ω_c t', desc: 'Local oscillator.', x: 16, y: 136, w: 106, h: 44 },
        { id: 'sum1', title: 'Σ (+)', desc: 'Forms x₁(t) = cos(ω_c t) + m(t).', x: 164, y: 36, w: 42, h: 42, shape: 'circle' },
        { id: 'sum2', title: 'Σ (-)', desc: 'Forms x₂(t) = cos(ω_c t) - m(t).', x: 164, y: 136, w: 42, h: 42, shape: 'circle' },
        { id: 'nl1', title: 'NL Device 1', subtitle: 'a x₁ + b x₁²', desc: 'Upper square-law element.', x: 256, y: 34, w: 112, h: 46 },
        { id: 'nl2', title: 'NL Device 2', subtitle: 'a x₂ + b x₂²', desc: 'Lower square-law element.', x: 256, y: 134, w: 112, h: 46 },
        { id: 'diff', title: 'Σ', desc: 'Outputs z(t) = y₁(t) - y₂(t).', x: 420, y: 84, w: 46, h: 46, shape: 'circle' },
        { id: 'bpf', title: 'BPF (±ω_c)', subtitle: '4b m(t)cos ω_c t', desc: 'Isolates DSB-SC component.', x: 520, y: 83, w: 136, h: 48 },
      ],
      structuralPaths: [
        'M 136 57 L 136 146 L 164 146',
        'M 148 157 L 148 68 L 164 68',
        'M 206 157 L 256 157',
        'M 368 57 L 443 57 L 443 84',
        'M 368 157 L 443 157 L 443 130',
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 122 57 L 164 57', lx: 143, ly: 47 },
        { signalId: 'c_carrier', label: 'cos ω_c t', path: 'M 122 157 L 164 157', lx: 143, ly: 147 },
        { signalId: 'mod_nl_x1', label: 'x₁(t)', path: 'M 206 57 L 256 57', lx: 231, ly: 47 },
        { signalId: 'mod_nl_z', label: 'z(t)', path: 'M 466 107 L 520 107', lx: 493, ly: 97 },
        { signalId: 's_mod', label: 's_DSB', path: 'M 656 107 L 716 107', lx: 686, ly: 97 },
      ],
    };
  }

  if (modType === 'SSB' && arch === 'ssb-hartley') {
    return {
      title: 'SSB Phase-Shift (Hartley) Modulator',
      referenceNote: 'Hilbert Transform m_h(t) = H{m(t)} paired with -90° carrier shifter.',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'msg', title: 'Message m(t)', desc: 'Baseband signal m(t).', x: 16, y: 40, w: 112, h: 44 },
        { id: 'hilb', title: 'Hilbert Transform', subtitle: '-90° Baseband', desc: 'Shifts spectral components by -90°.', x: 146, y: 140, w: 130, h: 46 },
        { id: 'osc', title: 'Carrier Osc', subtitle: 'A_c cos(ω_c t)', desc: 'Local carrier.', x: 244, y: 88, w: 114, h: 42 },
        { id: 'ps90', title: '-90° Shifter', subtitle: 'A_c sin(ω_c t)', desc: 'Generates quadrature carrier.', x: 374, y: 88, w: 110, h: 42 },
        { id: 'mul1', title: '×', desc: 'Multiplies m(t)·A_c cos(ω_c t).', x: 396, y: 34, w: 42, h: 42, shape: 'circle' },
        { id: 'mul2', title: '×', desc: 'Multiplies m_h(t)·A_c sin(ω_c t).', x: 396, y: 142, w: 42, h: 42, shape: 'circle' },
        { id: 'sum', title: '±', desc: 'Cancels unwanted sideband.', x: 526, y: 86, w: 46, h: 46, shape: 'circle' },
        { id: 'out', title: 'SSB Output', subtitle: 's_SSB(t)', desc: 'Single-sideband output.', x: 616, y: 85, w: 114, h: 48 },
      ],
      structuralPaths: [
        'M 136 55 L 136 163 L 146 163',
        'M 301 88 L 301 66 L 396 66',
        'M 358 109 L 374 109',
        'M 417 130 L 417 142',
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 128 55 L 396 55', lx: 256, ly: 44 },
        { signalId: 'mod_hilbert', label: 'm_h(t)', path: 'M 276 163 L 396 163', lx: 336, ly: 153 },
        { signalId: 'mod_hartley_upper', label: 'Upper', path: 'M 438 55 L 549 55 L 549 86', lx: 495, ly: 44 },
        { signalId: 'mod_hartley_lower', label: 'Lower', path: 'M 438 163 L 549 163 L 549 132', lx: 495, ly: 153 },
        { signalId: 's_mod', label: 's_SSB', path: 'M 572 109 L 616 109', lx: 594, ly: 98 },
      ],
    };
  }

  if (modType === 'SSB' && arch === 'ssb-weaver') {
    return {
      title: 'Weaver Phasing SSB Generation',
      referenceNote: 'Sub-carrier 90° Mixers -> LPF -> RF LO 90° Mixers -> Summer.',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'msg', title: 'Audio Input', subtitle: 'm(t)', desc: 'Baseband audio input.', x: 16, y: 86, w: 102, h: 46 },
        { id: 'm1', title: 'Mixer I₁', desc: 'Mixes with cos(ω₀ t).', x: 162, y: 26, w: 96, h: 42 },
        { id: 'm2', title: 'Mixer Q₁', desc: 'Mixes with sin(ω₀ t).', x: 162, y: 148, w: 96, h: 42 },
        { id: 'sub', title: 'Sub-carrier LO', subtitle: '90° Split', desc: 'Mid-band sub-carrier ω₀ = B/2.', x: 152, y: 88, w: 116, h: 40 },
        { id: 'lpf1', title: 'LPF I', desc: 'Isolates folded baseband.', x: 300, y: 26, w: 80, h: 42 },
        { id: 'lpf2', title: 'LPF Q', desc: 'Isolates folded quadrature.', x: 300, y: 148, w: 80, h: 42 },
        { id: 'm3', title: 'Mixer I₂', desc: 'Upconverts I branch to RF.', x: 424, y: 26, w: 96, h: 42 },
        { id: 'm4', title: 'Mixer Q₂', desc: 'Upconverts Q branch to RF.', x: 424, y: 148, w: 96, h: 42 },
        { id: 'sum', title: '+', desc: 'Cancels unwanted sideband in-band.', x: 564, y: 86, w: 46, h: 46, shape: 'circle' },
        { id: 'out', title: 'RF Output', subtitle: 's_SSB', desc: 'Clean Weaver SSB output.', x: 646, y: 86, w: 102, h: 46 },
      ],
      structuralPaths: [
        'M 136 109 L 136 169 L 162 169',
        'M 210 88 L 210 68',
        'M 210 128 L 210 148',
        'M 258 47 L 300 47',
        'M 258 169 L 300 169',
        'M 520 47 L 587 47 L 587 86',
        'M 520 169 L 587 169 L 587 132',
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 118 109 L 136 109 L 136 47 L 162 47', lx: 132, ly: 76 },
        { signalId: 'mod_weaver_i', label: 'I_LPF', path: 'M 380 47 L 424 47', lx: 402, ly: 37 },
        { signalId: 'mod_weaver_q', label: 'Q_LPF', path: 'M 380 169 L 424 169', lx: 402, ly: 159 },
        { signalId: 's_mod', label: 's_SSB', path: 'M 610 109 L 646 109', lx: 628, ly: 98 },
      ],
    };
  }

  if (modType === 'SSB') {
    return {
      title: 'SSB Filter Method (Product Modulator + Sharp Sideband BPF)',
      referenceNote: 'Node A is DSB-SC before sideband filtering selects USB or LSB.',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'msg', title: 'Message m(t)', desc: 'Baseband signal.', x: 20, y: 50, w: 120, h: 48 },
        { id: 'mul', title: '×', desc: 'Multiplies m(t) and cos(ω_c t).', x: 204, y: 52, w: 44, h: 44, shape: 'circle' },
        { id: 'osc', title: 'Carrier Osc', subtitle: 'cos(ω_c t)', desc: 'Carrier frequency source.', x: 168, y: 142, w: 116, h: 44 },
        { id: 'bpf', title: 'Bandpass Filter', subtitle: 'Select USB/LSB', desc: 'Suppresses unwanted sideband.', x: 356, y: 50, w: 156, h: 48, badge: 'Click to Configure' },
        { id: 'out', title: 'SSB Output', subtitle: 's_out(t)', desc: 'Single sideband output.', x: 582, y: 50, w: 132, h: 48 },
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 140 74 L 204 74', lx: 172, ly: 63 },
        { signalId: 'c_carrier', label: 'cos ω_c t', path: 'M 226 142 L 226 96', lx: 256, ly: 120 },
        { signalId: 'mod_ssb_dsb', label: 'Node A (DSB)', path: 'M 248 74 L 356 74', lx: 302, ly: 63 },
        { signalId: 's_mod', label: 's_out(t)', path: 'M 512 74 L 582 74', lx: 547, ly: 63 },
      ],
    };
  }

  if (modType === 'VSB') {
    return {
      title: 'Vestigial Sideband (VSB) Modulator Architecture',
      referenceNote: 'Product Modulator -> DSB-SC -> Sideband Shaping Filter H_VSB(f).',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'msg', title: 'Message m(t)', desc: 'Wideband video/baseband input.', x: 24, y: 50, w: 120, h: 48 },
        { id: 'prod', title: 'Product Modulator', desc: 'Generates DSB-SC intermediate wave.', x: 210, y: 50, w: 144, h: 48 },
        { id: 'lo', title: 'Local Oscillator', subtitle: 'c(t) = A_c cos(2πf_c t)', desc: 'Carrier reference.', x: 218, y: 142, w: 128, h: 46 },
        { id: 'vsbf', title: 'Side Band Shaping Filter', subtitle: 'Vestigial H_VSB(f)', desc: 'Passes one full sideband + small vestige.', x: 432, y: 50, w: 162, h: 48, badge: 'Click to Configure' },
        { id: 'out', title: 'VSB-SC Wave', subtitle: 's_VSB(t)', desc: 'Spectrally efficient output.', x: 646, y: 50, w: 112, h: 48 },
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 144 74 L 210 74', lx: 177, ly: 63 },
        { signalId: 'c_carrier', label: 'c(t)', path: 'M 282 142 L 282 98', lx: 302, ly: 120 },
        { signalId: 'mod_vsb_dsb', label: 'DSB-SC', path: 'M 354 74 L 432 74', lx: 393, ly: 63 },
        { signalId: 's_mod', label: 'VSB', path: 'M 594 74 L 646 74', lx: 620, ly: 63 },
      ],
    };
  }

  if (modType === 'FM' && arch === 'fm-armstrong') {
    return {
      title: 'Indirect FM Modulator — Armstrong Method',
      referenceNote: 'Integrator -> NBFM -> ×64 -> Mixer (10.9 MHz) -> ×48 -> Wideband FM.',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'int', title: 'Integrator ∫', subtitle: 'a(t)', desc: 'Integrates m(t) to convert PM into FM.', x: 14, y: 40, w: 86, h: 44 },
        { id: 'dsb', title: 'DSB-SC Mod', desc: 'Multiplies a(t) with -90° carrier.', x: 134, y: 40, w: 96, h: 44 },
        { id: 'sum', title: 'Σ', desc: 'Adds carrier cos(ω_c t) to form NBFM.', x: 266, y: 41, w: 42, h: 42, shape: 'circle' },
        { id: 'm64', title: 'Freq Mult ×64', subtitle: '2⁶ Stage', desc: 'Scales carrier & Δf₁.', x: 350, y: 40, w: 102, h: 44 },
        { id: 'conv', title: 'Freq Converter', subtitle: 'Mix 10.9 MHz', desc: 'Heterodynes to IF.', x: 484, y: 40, w: 106, h: 44 },
        { id: 'm48', title: 'Freq Mult ×48', subtitle: '2⁴ × 3 Stage', desc: 'Scales to final WBFM carrier.', x: 622, y: 40, w: 106, h: 44 },
        { id: 'xtal', title: 'Crystal Osc', subtitle: '200 kHz / -π/2', desc: 'High-stability crystal reference.', x: 120, y: 136, w: 124, h: 44 },
      ],
      structuralPaths: [
        'M 230 62 L 266 62',
        'M 244 158 L 287 158 L 287 83',
        'M 452 62 L 484 62',
        'M 590 62 L 622 62',
      ],
      wires: [
        { signalId: 'mod_fm_integral', label: 'a(t)', path: 'M 100 62 L 134 62', lx: 117, ly: 51 },
        { signalId: 'c_carrier', label: 'c(t)', path: 'M 182 136 L 182 84', lx: 202, ly: 112 },
        { signalId: 'mod_fm_nbfm', label: 'NBFM', path: 'M 308 62 L 350 62', lx: 329, ly: 51 },
        { signalId: 's_mod', label: 'WBFM s(t)', path: 'M 728 62 L 764 62', lx: 746, ly: 51 },
      ],
    };
  }

  if (modType === 'FM') {
    return {
      title: 'Direct / Phase-Integration FM Modulator',
      referenceNote: 'Integrator -> Product Modulator (A_c sin 2πf_c t) -> 2πk_f -> Σ.',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'msg', title: 'Message m(t)', desc: 'Baseband signal.', x: 16, y: 44, w: 108, h: 46 },
        { id: 'int', title: 'Integrator', subtitle: '∫m(τ)dτ', desc: 'Integrates message because ω_i(t) = dθ/dt.', x: 162, y: 44, w: 108, h: 46 },
        { id: 'prod', title: 'Product Modulator', desc: 'Mixes integrated phase with quadrature carrier.', x: 318, y: 44, w: 128, h: 46 },
        { id: 'ps', title: '-90° Phase Shifter', subtitle: 'A_c sin(2πf_c t)', desc: 'Shifts local carrier by -90°.', x: 318, y: 140, w: 128, h: 44 },
        { id: 'kf', title: 'Gain 2πk_f', desc: 'Angular frequency sensitivity scaling.', x: 492, y: 44, w: 94, h: 46 },
        { id: 'sum', title: 'Σ', desc: 'Combines carrier and quadrature FM term.', x: 626, y: 45, w: 44, h: 44, shape: 'circle' },
      ],
      structuralPaths: [
        'M 446 67 L 492 67',
        'M 586 67 L 626 67',
        'M 446 162 L 648 162 L 648 89',
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 124 67 L 162 67', lx: 143, ly: 56 },
        { signalId: 'mod_fm_integral', label: '∫m dt', path: 'M 270 67 L 318 67', lx: 294, ly: 56 },
        { signalId: 'c_carrier', label: 'c(t)', path: 'M 382 140 L 382 90', lx: 404, ly: 116 },
        { signalId: 's_mod', label: 's_FM(t)', path: 'M 670 67 L 732 67', lx: 701, ly: 56 },
      ],
    };
  }

  if (modType === 'PM') {
    return {
      title: `Phase Modulation (${arch === 'pm-armstrong' ? 'Indirect Armstrong' : 'Direct'}) Architecture`,
      referenceNote: 's_PM(t) = A_c cos(2πf_c t + k_p m(t)) with peak phase deviation Δφ = k_p A_m.',
      viewBox: '0 0 780 210',
      nodes: [
        { id: 'msg', title: 'Message m(t)', desc: 'Baseband signal.', x: 24, y: 50, w: 120, h: 48 },
        { id: 'kp', title: 'Sensitivity k_p', subtitle: 'Δφ(t) = k_p m(t)', desc: 'Scales message amplitude directly to phase radians.', x: 210, y: 50, w: 144, h: 48 },
        { id: 'osc', title: 'Carrier Osc', subtitle: 'A_c cos(2πf_c t)', desc: 'Unmodulated carrier.', x: 218, y: 142, w: 128, h: 46 },
        { id: 'pm', title: 'Phase Modulator', subtitle: 'cos(ω_c t + Δφ)', desc: 'Modulates instantaneous carrier phase directly.', x: 432, y: 50, w: 152, h: 48 },
        { id: 'out', title: 'PM Output', subtitle: 's_PM(t)', desc: 'Constant-envelope phase-modulated wave.', x: 638, y: 50, w: 112, h: 48 },
      ],
      wires: [
        { signalId: 'm_processed', label: 'm(t)', path: 'M 144 74 L 210 74', lx: 177, ly: 63 },
        { signalId: 'mod_pm_phase', label: 'Δφ(t)', path: 'M 354 74 L 432 74', lx: 393, ly: 63 },
        { signalId: 'c_carrier', label: 'c(t)', path: 'M 282 142 L 480 98', lx: 380, ly: 132 },
        { signalId: 's_mod', label: 's_PM(t)', path: 'M 584 74 L 638 74', lx: 611, ly: 63 },
      ],
    };
  }

  if (modType === 'ASK') {
    return {
      title: 'ASK Modulator (Reference Architecture)',
      referenceNote: 'Digital Message Signal (101010110) × Carrier C(t) = cos(ω_c t) → ASK Signal.',
      viewBox: '0 0 760 210',
      nodes: [
        { id: 'msg', title: 'Digital Message', subtitle: '101010110', desc: 'Unipolar binary sequence driving ON/OFF carrier keying.', x: 26, y: 50, w: 158, h: 48 },
        { id: 'mul', title: '×', subtitle: 'Multiplier', desc: 'Multiplies digital message by cosine carrier C(t) = cos(ω_c t).', x: 316, y: 51, w: 46, h: 46, shape: 'circle' },
        { id: 'car', title: 'Carrier Signal', subtitle: 'C(t) = cos(ω_c t)', desc: 'High-frequency cosine carrier oscillator.', x: 264, y: 140, w: 150, h: 46 },
        { id: 'out', title: 'ASK Signal', subtitle: 's_ASK(t)', desc: 'Amplitude-Shift-Keyed passband waveform.', x: 548, y: 50, w: 154, h: 48 },
      ],
      wires: [
        { signalId: 'mod_digital_bb', label: 'b_k', path: 'M 184 74 L 316 74', lx: 250, ly: 62 },
        { signalId: 'c_carrier', label: 'cos(ω_c t)', path: 'M 339 140 L 339 97', lx: 382, ly: 118 },
        { signalId: 's_mod', label: 'ASK Signal', path: 'M 362 74 L 548 74', lx: 455, ly: 62 },
      ],
    };
  }

  if (modType === 'FSK') {
    return {
      title: 'BFSK Modulator (Interleaver Architecture)',
      referenceNote: 'Φ_BFSK = m₀(t)cos[ω_c0 t] + m₁(t)cos[ω_c1 t] combining space and mark branches.',
      viewBox: '0 0 760 265',
      nodes: [
        { id: 'm0', title: 'm₀(t)', subtitle: 'Space Bits (0)', desc: 'Inverted bit stream gating lower carrier frequency ω_c0.', x: 24, y: 36, w: 108, h: 44 },
        { id: 'mul0', title: '×', subtitle: 'cos ω_c0 t', desc: 'Space carrier multiplier producing m₀(t)cos[ω_c0 t].', x: 210, y: 36, w: 44, h: 44, shape: 'circle' },
        { id: 'm1', title: 'm₁(t)', subtitle: 'Mark Bits (1)', desc: 'Direct bit stream gating higher carrier frequency ω_c1.', x: 24, y: 162, w: 108, h: 44 },
        { id: 'mul1', title: '×', subtitle: 'cos ω_c1 t', desc: 'Mark carrier multiplier producing m₁(t)cos[ω_c1 t].', x: 210, y: 162, w: 44, h: 44, shape: 'circle' },
        { id: 'inter', title: 'Interleaver', subtitle: 'Combiner', desc: 'Interleaves space and mark bursts cleanly into Φ_BFSK.', x: 416, y: 98, w: 138, h: 52 },
        { id: 'out', title: 'Φ_BFSK', subtitle: 'Output', desc: 'Binary FSK constant-envelope passband waveform.', x: 616, y: 98, w: 112, h: 52 },
      ],
      wires: [
        { signalId: 'mod_digital_bb', label: 'm₀(t)', path: 'M 132 58 L 210 58', lx: 171, ly: 46 },
        { signalId: 'mod_digital_bb', label: 'm₁(t)', path: 'M 132 184 L 210 184', lx: 171, ly: 172 },
        { signalId: 'c_carrier', label: 'cos ω_c0 t', path: 'M 254 58 L 485 58 L 485 98', lx: 366, ly: 46 },
        { signalId: 'c_carrier', label: 'cos ω_c1 t', path: 'M 254 184 L 485 184 L 485 150', lx: 366, ly: 172 },
        { signalId: 's_mod', label: 'Φ_BFSK', path: 'M 554 124 L 616 124', lx: 585, ly: 112 },
      ],
    };
  }

  if (modType === 'BPSK') {
    return {
      title: 'BPSK Modulator (Bipolar NRZ + Product Modulator)',
      referenceNote: 'Logic "0" → +A cos(ω_c t) (φ=0°), Logic "1" → −A cos(ω_c t) (φ=180°).',
      viewBox: '0 0 760 220',
      nodes: [
        { id: 'data', title: 'Binary Data', subtitle: '0 / 1', desc: 'Serial binary message stream.', x: 24, y: 48, w: 118, h: 48 },
        { id: 'nrz', title: 'Bipolar NRZ', subtitle: 'Encoder (±1)', desc: 'Maps binary 0/1 to opposite polarity +1 / −1 levels.', x: 196, y: 48, w: 132, h: 48 },
        { id: 'pm', title: 'Product Modulator', subtitle: 'Balanced Mixer', desc: 'Inverts carrier phase by 180° on bit transitions.', x: 386, y: 48, w: 158, h: 48 },
        { id: 'car', title: 'Carrier Generator', subtitle: 'A cos(ω_c t)', desc: 'Reference sinusoidal carrier oscillator.', x: 392, y: 146, w: 146, h: 46 },
        { id: 'out', title: 'Φ_BPSK', subtitle: 'Output', desc: 'Phase-reversed constant-envelope BPSK waveform.', x: 608, y: 48, w: 118, h: 48 },
      ],
      wires: [
        { signalId: 'mod_digital_bb', label: 'NRZ', path: 'M 142 72 L 196 72', lx: 169, ly: 60 },
        { signalId: 'mod_digital_bb', label: '±1', path: 'M 328 72 L 386 72', lx: 357, ly: 60 },
        { signalId: 'c_carrier', label: 'cos(ω_c t)', path: 'M 465 146 L 465 96', lx: 506, ly: 122 },
        { signalId: 's_mod', label: 'Φ_BPSK', path: 'M 544 72 L 608 72', lx: 576, ly: 60 },
      ],
    };
  }

  if (modType === 'DPSK') {
    return {
      title: 'DPSK Transmitter (Differential Encoder + Bipolar NRZ + Product Modulator)',
      referenceNote: 'b_k = d_k ⊕ b_{k−1} (1-bit delay T_b) → Bipolar NRZ (±1) → Product Modulator × cos(ω_c t).',
      viewBox: '0 0 780 230',
      nodes: [
        { id: 'data', title: 'Binary Signal', subtitle: 'd_k (0/1)', desc: 'Incoming serial binary data stream.', x: 20, y: 48, w: 118, h: 48 },
        { id: 'xor', title: '⊕', subtitle: 'XOR', desc: 'Differential encoder XORs current bit with previous encoded bit b_{k−1}.', x: 186, y: 49, w: 46, h: 46, shape: 'circle' },
        { id: 'delay', title: 'Delay T_b', subtitle: '1-Bit Memory', desc: 'Stores previous differentially encoded bit for 1 symbol interval T_b.', x: 152, y: 148, w: 114, h: 44 },
        { id: 'nrz', title: 'Bipolar NRZ', subtitle: 'Encoder (±1)', desc: 'Maps differentially encoded bits to antipodal +1 / −1 voltage levels.', x: 300, y: 48, w: 132, h: 48 },
        { id: 'pm', title: '×', subtitle: 'Product Mod', desc: 'Multiplies NRZ sequence by carrier cos(ω_c t) producing DPSK signal.', x: 492, y: 49, w: 46, h: 46, shape: 'circle' },
        { id: 'car', title: 'Carrier Signal', subtitle: 'cos(ω_c t)', desc: 'Unmodulated cosine reference carrier.', x: 448, y: 148, w: 134, h: 44 },
        { id: 'out', title: 'DPSK Signal', subtitle: 's_DPSK(t)', desc: 'Differentially phase-shift-keyed passband waveform.', x: 616, y: 48, w: 132, h: 48 },
      ],
      structuralPaths: [
        'M 266 72 L 282 72 L 282 170 L 266 170',
        'M 209 148 L 209 95',
      ],
      wires: [
        { signalId: 'mod_digital_bb', label: 'd_k', path: 'M 138 72 L 186 72', lx: 162, ly: 60 },
        { signalId: 'mod_digital_bb', label: 'b_k', path: 'M 232 72 L 300 72', lx: 266, ly: 60 },
        { signalId: 'mod_digital_bb', label: '±1', path: 'M 432 72 L 492 72', lx: 462, ly: 60 },
        { signalId: 'c_carrier', label: 'cos(ω_c t)', path: 'M 515 148 L 515 95', lx: 556, ly: 122 },
        { signalId: 's_mod', label: 'DPSK', path: 'M 538 72 L 616 72', lx: 577, ly: 60 },
      ],
    };
  }

  if (modType === 'QPSK' || modType === 'PSK') {
    return {
      title: 'QPSK Modulator (2-Bit S/P Splitter + Orthogonal BPSK-I / BPSK-Q)',
      referenceNote: 'Splits digital data into Odd (I) and Even (Q) streams, modulates 0° and 90° carriers, and sums.',
      viewBox: '0 0 780 270',
      nodes: [
        { id: 'sp', title: 'Bit Splitter', subtitle: '2-Bit S/P (Odd/Even)', desc: 'Separates serial bits into parallel Odd (I) and Even (Q) streams.', x: 24, y: 102, w: 144, h: 58 },
        { id: 'bpski', title: 'BPSK - I', subtitle: 'Odd Branch', desc: 'Modulates odd bits onto in-phase local oscillator.', x: 274, y: 30, w: 128, h: 48 },
        { id: 'lo', title: 'Local Oscillator', subtitle: 'Carrier Signal', desc: 'Generates reference cosine carrier for I and 90° shifter.', x: 432, y: 80, w: 124, h: 46 },
        { id: 'ps90', title: '90° Phase', subtitle: 'Shifter', desc: 'Shifts LO carrier by 90° to generate orthogonal quadrature sine.', x: 274, y: 106, w: 112, h: 44 },
        { id: 'bpskq', title: 'BPSK - Q', subtitle: 'Even Branch', desc: 'Modulates even bits onto 90° quadrature carrier.', x: 274, y: 186, w: 128, h: 48 },
        { id: 'sum', title: '+', subtitle: 'Summer', desc: 'Combines BPSK-I and BPSK-Q into 4-phase QPSK waveform.', x: 582, y: 108, w: 46, h: 46, shape: 'circle' },
        { id: 'out', title: 'QPSK Output', subtitle: 's_QPSK(t)', desc: 'Orthogonal 2-bit-per-symbol passband signal.', x: 658, y: 108, w: 102, h: 46 },
      ],
      wires: [
        { signalId: 'mod_digital_bb', label: 'Odd (I)', path: 'M 168 118 L 220 118 L 220 54 L 274 54', lx: 222, ly: 42 },
        { signalId: 'mod_digital_bb', label: 'Even (Q)', path: 'M 168 144 L 220 144 L 220 210 L 274 210', lx: 222, ly: 224 },
        { signalId: 'c_carrier', label: 'LO', path: 'M 432 103 L 338 78', lx: 406, ly: 76 },
        { signalId: 'c_carrier', label: 'LO 90°', path: 'M 330 150 L 330 186', lx: 364, ly: 168 },
        { signalId: 's_mod', label: 'I+Q', path: 'M 402 54 L 605 54 L 605 108', lx: 500, ly: 42 },
        { signalId: 's_mod', label: 'Q', path: 'M 402 210 L 605 210 L 605 154', lx: 500, ly: 224 },
        { signalId: 's_mod', label: 'QPSK', path: 'M 628 131 L 658 131', lx: 643, ly: 118 },
      ],
    };
  }

  return {
    title: 'QAM Modulator (S/P + Dual DAC + Orthogonal Product Modulators)',
    referenceNote: 'Maps multi-bit I/Q words via DACs to multi-level PAM streams modulating 0° and 90° carriers.',
    viewBox: '0 0 780 270',
    nodes: [
      { id: 'sp', title: 'S/P Converter', subtitle: 'Serial → Parallel', desc: 'Splits incoming bit stream into parallel I-axis and Q-axis words.', x: 20, y: 66, w: 120, h: 132 },
      { id: 'daci', title: 'DAC (I)', subtitle: 'Digital → Analog', desc: 'Converts I-branch bits into multi-level amplitude symbol.', x: 186, y: 42, w: 124, h: 52 },
      { id: 'dacq', title: 'DAC (Q)', subtitle: 'Digital → Analog', desc: 'Converts Q-branch bits into multi-level amplitude symbol.', x: 186, y: 170, w: 124, h: 52 },
      { id: 'pmi', title: 'Product Mod', subtitle: 'I Channel', desc: 'Multiplies I-level by reference cosine LO.', x: 368, y: 42, w: 128, h: 52 },
      { id: 'pmq', title: 'Product Mod', subtitle: 'Q Channel', desc: 'Multiplies Q-level by 90° phase-shifted LO.', x: 368, y: 170, w: 128, h: 52 },
      { id: 'lo', title: 'Local Oscillator', subtitle: 'Carrier Signal', desc: 'Reference carrier driving I mixer and 90° phase shifter.', x: 524, y: 108, w: 116, h: 46 },
      { id: 'ps90', title: '90° Phase', subtitle: 'Shifter', desc: 'Generates orthogonal quadrature carrier.', x: 376, y: 108, w: 112, h: 46 },
      { id: 'sum', title: '+', subtitle: 'Summer', desc: 'Sums orthogonal AM streams into M-QAM passband signal.', x: 668, y: 108, w: 46, h: 46, shape: 'circle' },
    ],
    wires: [
      { signalId: 'mod_digital_bb', label: 'I bits', path: 'M 140 68 L 186 68', lx: 163, ly: 56 },
      { signalId: 'mod_digital_bb', label: 'Q bits', path: 'M 140 196 L 186 196', lx: 163, ly: 184 },
      { signalId: 'mod_digital_bb', label: 'I_k', path: 'M 310 68 L 368 68', lx: 339, ly: 56 },
      { signalId: 'mod_digital_bb', label: 'Q_k', path: 'M 310 196 L 368 196', lx: 339, ly: 184 },
      { signalId: 'c_carrier', label: 'LO', path: 'M 524 131 L 488 131', lx: 506, ly: 120 },
      { signalId: 's_mod', label: 'I·cos', path: 'M 496 68 L 691 68 L 691 108', lx: 590, ly: 56 },
      { signalId: 's_mod', label: 'Q·sin', path: 'M 496 196 L 691 196 L 691 154', lx: 590, ly: 208 },
      { signalId: 's_mod', label: 'QAM', path: 'M 714 131 L 764 131', lx: 739, ly: 118 },
    ],
  };
}

export const ModulatorSchematic: React.FC<ModulatorSchematicProps> = ({
  modulationType,
  architecture,
  selectedSignalId,
  selectedCircuitNodeId,
  isPlayingFlow = false,
  onSelectSignal,
  onSelectCircuitBlock,
}) => {
  const spec = getModulatorSpec(modulationType, architecture);
  const [internalSelectedNode, setInternalSelectedNode] = useState<SchematicNode | null>(null);
  const activeNodeId = selectedCircuitNodeId !== undefined ? selectedCircuitNodeId : internalSelectedNode?.id ?? null;
  const activeNode = spec.nodes.find((n) => n.id === activeNodeId) ?? internalSelectedNode;
  const isVertical = spec.viewBox === '0 0 430 430';

  const handleSelectNode = (node: SchematicNode) => {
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
        <h3 className="text-[14px] font-bold text-[#13253b]">{spec.title}</h3>
        <span className="text-[11px] font-medium text-[#1d5bbf]">Click any circuit block or wire</span>
      </div>

      {/* Light-Theme Engineering Diagram Surface matching Pages 2-4 */}
      <div className="w-full overflow-x-auto bg-[#fafcfe] rounded-lg p-3 border border-slate-200">
        <svg
          viewBox={spec.viewBox}
          className={`w-full h-auto select-none ${isVertical ? 'max-w-[430px] mx-auto' : ''}`}
        >
          <defs>
            <marker id="mod-arr-navy" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#163458" />
            </marker>
            <marker id="mod-arr-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d5bbf" />
            </marker>
          </defs>

          {spec.structuralPaths?.map((d, idx) => (
            <path
              key={`struct-${idx}`}
              d={d}
              fill="none"
              stroke="#475569"
              strokeWidth="1.6"
              markerEnd="url(#mod-arr-navy)"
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
                  stroke={active ? '#1d5bbf' : '#334155'}
                  strokeWidth={active ? '2.8' : '1.7'}
                  strokeDasharray={active && isPlayingFlow ? '7 4' : undefined}
                  markerEnd={active ? 'url(#mod-arr-blue)' : 'url(#mod-arr-navy)'}
                />
                <rect
                  x={w.lx - 30}
                  y={w.ly - 9}
                  width="60"
                  height="16"
                  rx="4"
                  fill={active ? '#1d5bbf' : '#ffffff'}
                  stroke={active ? '#163458' : '#cbd5e1'}
                />
                <text
                  x={w.lx}
                  y={w.ly + 2.5}
                  textAnchor="middle"
                  fill={active ? '#ffffff' : '#13253b'}
                  fontSize="9"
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
                  aria-label={`Inspect circuit block ${node.title}`}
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
                    y={cy + 5}
                    textAnchor="middle"
                    fill="#13253b"
                    fontSize="16"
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
                aria-label={`Inspect circuit block ${node.title}`}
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
                  rx="8"
                  fill={isSel ? '#eef5ff' : '#ffffff'}
                  stroke={isSel ? '#1d5bbf' : '#163458'}
                  strokeWidth={isSel ? '2.6' : '1.6'}
                />
                <text
                  x={node.x + node.w / 2}
                  y={node.y + (node.subtitle ? 20 : 28)}
                  textAnchor="middle"
                  fill="#13253b"
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {node.title}
                </text>
                {node.subtitle && (
                  <text
                    x={node.x + node.w / 2}
                    y={node.y + 35}
                    textAnchor="middle"
                    fill="#475569"
                    fontSize="9.5"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {node.subtitle}
                  </text>
                )}
                {node.badge && (
                  <g transform={`translate(${node.x + node.w / 2 - 42}, ${node.y + node.h + 4})`}>
                    <rect width="84" height="14" rx="7" fill="#eef5ff" stroke="#bfdbfe" />
                    <text
                      x="42"
                      y="10"
                      textAnchor="middle"
                      fill="#1d5bbf"
                      fontSize="7.5"
                      fontWeight="600"
                      fontFamily="IBM Plex Sans, sans-serif"
                    >
                      {node.badge}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <p className="text-[11px] font-mono text-slate-600">{spec.referenceNote}</p>

      {activeNode && (
        <div
          data-testid="modulator-circuit-node-info"
          className="px-3 py-2 rounded-lg border border-blue-200 bg-[#eef5ff] text-xs text-[#13253b] flex items-center justify-between gap-2"
        >
          <div>
            <span className="font-semibold">{activeNode.title}: </span>
            <span>{activeNode.desc}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setInternalSelectedNode(null);
              onSelectCircuitBlock?.(null);
            }}
            className="text-[#1d5bbf] hover:underline font-medium shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
};
