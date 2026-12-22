import { formatFrequency, resolveEquivalentCarrierModel } from '../utils/frequencyUnits';
import { applyBandPassFilter, applyLowPassFilter, hilbertTransform } from './signals';
import type { SignalData, SimulationParams } from './types';

export interface ModulationOutput {
  modulated: SignalData;
  carrier: SignalData;
  intermediates: Record<string, SignalData>;
  envelopeOrPhase: Float64Array;
  theoreticalBandwidthHz: number;
  carsonBandwidthHz: number;
  amModulationIndex: number;
  isOvermodulated: boolean;
  fmBeta: number;
  pmDeltaPhi: number;
  amPowerEfficiencyPct: number;
}

const PRBS_BITS = [1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1];

export function runModulation(message: SignalData, params: SimulationParams): ModulationOutput {
  const {
    fs,
    sampleCount,
    carrierAmplitude: ac,
    carrierFrequency: fcRaw,
    carrierPhaseDeg,
    amModIndex: mu,
    fmFreqDeviation: deltaF,
    pmPhaseSensitivity: kp,
    messageAmplitude: am,
    messageFrequency: fm,
    modulationType,
    modulatorArch,
    ssbSideband,
    bitRateBps,
  } = params;

  const actualCarrierHz = params.actualCarrierFreqHz ?? fcRaw;
  const carrierModel = resolveEquivalentCarrierModel(actualCarrierHz, fm, fs);
  const fc = carrierModel.effectiveSimCarrierHz;

  const time = message.time;
  const phiC = (carrierPhaseDeg * Math.PI) / 180;

  // Compute carrier c(t)
  const carrierSamples = new Float64Array(sampleCount);
  const carrierQuadSamples = new Float64Array(sampleCount);
  for (let n = 0; n < sampleCount; n++) {
    const arg = 2 * Math.PI * fc * time[n] + phiC;
    carrierSamples[n] = ac * Math.cos(arg);
    carrierQuadSamples[n] = ac * Math.sin(arg);
  }

  const carrier: SignalData = {
    samples: carrierSamples,
    time,
    fs,
    metadata: {
      id: 'c_carrier',
      label: 'Carrier Oscillator c(t)',
      equation: carrierModel.usesEquivalentModel
        ? `c(t) = ${ac.toFixed(2)} cos(2π·${formatFrequency(actualCarrierHz)}·t)  [Sim IF ${fc.toFixed(0)} Hz]`
        : `c(t) = ${ac.toFixed(2)} cos(2π·${fc.toFixed(1)}t${carrierPhaseDeg !== 0 ? ` + ${carrierPhaseDeg}°` : ''})`,
      units: 'V',
      domainHint: 'passband',
      carrierFreqHz: actualCarrierHz,
      bandwidthHz: 0,
      notes: carrierModel.modelLabel,
    },
  };

  // Preserve actual message signal amplitude so Message Amplitude & Multitone Tone amplitudes propagate physically
  let peakMsg = 0;
  for (let n = 0; n < sampleCount; n++) {
    const absVal = Math.abs(message.samples[n]);
    if (absVal > peakMsg) peakMsg = absVal;
  }
  const mSig = message.samples;
  const effectiveMu = mu * peakMsg;

  const modSamples = new Float64Array(sampleCount);
  const envelopeOrPhase = new Float64Array(sampleCount);
  const intermediates: Record<string, SignalData> = {};

  let equation = '';
  let theoreticalBandwidthHz = 2 * fm;
  let carsonBandwidthHz = 2 * (deltaF + fm);
  const fmBeta = (deltaF * Math.max(peakMsg, 1e-6)) / Math.max(fm, 0.1);
  const pmDeltaPhi = kp * Math.max(peakMsg, 1e-6);
  const isOvermodulated = (modulationType === 'AM' || modulationType === 'DSB-LC') && effectiveMu > 1.0;
  const amPowerEfficiencyPct =
    modulationType === 'AM' || modulationType === 'DSB-LC'
      ? ((effectiveMu * effectiveMu) / (2 + effectiveMu * effectiveMu)) * 100
      : 100;

  let iqConstellation: Array<{ i: number; q: number; symbol?: string }> | undefined;

  if (modulationType === 'AM' || modulationType === 'DSB-LC') {
    if (modulationType === 'AM' && modulatorArch === 'am-square-law') {
      const vIn = new Float64Array(sampleCount);
      const vNl = new Float64Array(sampleCount);
      for (let n = 0; n < sampleCount; n++) {
        const msgScaled = 0.5 * ac * mu * mSig[n];
        vIn[n] = msgScaled + carrierSamples[n];
        // Square-law device: y = a1 * v + a2 * v^2
        vNl[n] = vIn[n] + (1 / Math.max(ac, 0.1)) * vIn[n] * vIn[n];
      }
      const bpfOut = applyBandPassFilter(vNl, fs, fc, Math.max(fm * 2.5, 25));
      for (let n = 0; n < sampleCount; n++) {
        modSamples[n] = bpfOut[n];
        envelopeOrPhase[n] = ac * (1 + mu * mSig[n]);
      }
      intermediates['mod_vin'] = {
        samples: vIn,
        time,
        fs,
        metadata: {
          id: 'mod_vin',
          label: 'Summer Output v_in(t) = m(t) + c(t)',
          equation: 'v_in(t) = m(t) + A_c cos(2πf_c t)',
          units: 'V',
          domainHint: 'passband',
        },
      };
      intermediates['mod_vnl'] = {
        samples: vNl,
        time,
        fs,
        metadata: {
          id: 'mod_vnl',
          label: 'Square-Law Nonlinear Output',
          equation: 'v_nl(t) = a₁v_in(t) + a₂v_in²(t)',
          units: 'V',
          domainHint: 'passband',
        },
      };
    } else if (modulationType === 'AM' && modulatorArch === 'am-switching') {
      const v1 = new Float64Array(sampleCount);
      const v2 = new Float64Array(sampleCount);
      for (let n = 0; n < sampleCount; n++) {
        const msgScaled = (Math.PI / 4) * ac * mu * mSig[n];
        v1[n] = msgScaled + carrierSamples[n];
        // Ideal switching diode conducts when carrier > 0
        v2[n] = carrierSamples[n] >= 0 ? Math.max(0, v1[n]) : 0;
      }
      const bpfOut = applyBandPassFilter(v2, fs, fc, Math.max(fm * 2.5, 25));
      // Scale passband BPF output by 2 to restore Ac envelope
      for (let n = 0; n < sampleCount; n++) {
        modSamples[n] = 2 * bpfOut[n];
        envelopeOrPhase[n] = ac * (1 + mu * mSig[n]);
      }
      intermediates['mod_v1'] = {
        samples: v1,
        time,
        fs,
        metadata: {
          id: 'mod_v1',
          label: 'Summer Output V₁(t)',
          equation: 'V₁(t) = m(t) + A_c cos(2πf_c t)',
          units: 'V',
          domainHint: 'passband',
        },
      };
      intermediates['mod_v2'] = {
        samples: v2,
        time,
        fs,
        metadata: {
          id: 'mod_v2',
          label: 'Switching Diode Output V₂(t)',
          equation: 'V₂(t) = V₁(t) · g_p(t)  [rectified at f_c]',
          units: 'V',
          domainHint: 'passband',
        },
      };
    } else {
      for (let n = 0; n < sampleCount; n++) {
        const env = ac * (1 + mu * mSig[n]);
        envelopeOrPhase[n] = env;
        modSamples[n] = env * Math.cos(2 * Math.PI * fc * time[n] + phiC);
      }
    }
    const prefix = modulationType === 'DSB-LC' ? 's_DSB-LC(t)' : 's_AM(t)';
    equation = `${prefix} = ${ac.toFixed(2)}[1 + ${mu.toFixed(2)}·m(t)]cos(2π·${fc.toFixed(0)}t)`;
    theoreticalBandwidthHz = 2 * fm;
  } else if (modulationType === 'DSB-SC') {
    if (modulatorArch === 'dsb-balanced') {
      const mInv = new Float64Array(sampleCount);
      const s1 = new Float64Array(sampleCount);
      const s2 = new Float64Array(sampleCount);
      for (let n = 0; n < sampleCount; n++) {
        mInv[n] = -mSig[n];
        const cNorm = Math.cos(2 * Math.PI * fc * time[n] + phiC);
        s1[n] = 0.5 * ac * (1 + mSig[n]) * cNorm;
        s2[n] = 0.5 * ac * (1 - mSig[n]) * cNorm;
        modSamples[n] = s1[n] - s2[n];
        envelopeOrPhase[n] = ac * mSig[n];
      }
      intermediates['mod_minv'] = {
        samples: mInv,
        time,
        fs,
        metadata: {
          id: 'mod_minv',
          label: '180° Inverted Message -m(t)',
          equation: '-m(t) = -1 · m(t)',
          units: 'V',
          domainHint: 'baseband',
        },
      };
      intermediates['mod_s1'] = {
        samples: s1,
        time,
        fs,
        metadata: {
          id: 'mod_s1',
          label: 'Upper AM Modulator M₁ Output s₁(t)',
          equation: 's₁(t) = ½A_c[1 + m_n(t)]cos(2πf_c t)',
          units: 'V',
          domainHint: 'passband',
          carrierFreqHz: fc,
        },
      };
      intermediates['mod_s2'] = {
        samples: s2,
        time,
        fs,
        metadata: {
          id: 'mod_s2',
          label: 'Lower AM Modulator M₂ Output s₂(t)',
          equation: 's₂(t) = ½A_c[1 - m_n(t)]cos(2πf_c t)',
          units: 'V',
          domainHint: 'passband',
          carrierFreqHz: fc,
        },
      };
    } else if (modulatorArch === 'dsb-ring') {
      const sqCarrier = new Float64Array(sampleCount);
      const vOut = new Float64Array(sampleCount);
      for (let n = 0; n < sampleCount; n++) {
        const w = Math.cos(2 * Math.PI * fc * time[n] + phiC) >= 0 ? 1 : -1;
        sqCarrier[n] = w;
        vOut[n] = ac * mSig[n] * w;
      }
      const bpfOut = applyBandPassFilter(vOut, fs, fc, Math.max(fm * 2.5, 25));
      for (let n = 0; n < sampleCount; n++) {
        // First harmonic of square wave is 4/pi; rescale to Ac
        modSamples[n] = (Math.PI / 4) * bpfOut[n];
        envelopeOrPhase[n] = ac * mSig[n];
      }
      intermediates['mod_sq_carrier'] = {
        samples: sqCarrier,
        time,
        fs,
        metadata: {
          id: 'mod_sq_carrier',
          label: 'Ring Switching Square Wave w(t)',
          equation: 'w(t) = sgn(cos(2πf_c t))',
          units: 'V',
          domainHint: 'passband',
          carrierFreqHz: fc,
        },
      };
      intermediates['mod_ring_vout'] = {
        samples: vOut,
        time,
        fs,
        metadata: {
          id: 'mod_ring_vout',
          label: 'Ring Bridge Output v_out(t) (Before BPF)',
          equation: 'v_out(t) = m(t) · w(t)',
          units: 'V',
          domainHint: 'passband',
        },
      };
    } else {
      // Non-linear balanced modulator
      const x1 = new Float64Array(sampleCount);
      const x2 = new Float64Array(sampleCount);
      const y1 = new Float64Array(sampleCount);
      const y2 = new Float64Array(sampleCount);
      const z = new Float64Array(sampleCount);
      for (let n = 0; n < sampleCount; n++) {
        const cosWct = Math.cos(2 * Math.PI * fc * time[n] + phiC);
        x1[n] = cosWct + mSig[n];
        x2[n] = cosWct - mSig[n];
        y1[n] = x1[n] + 0.25 * ac * x1[n] * x1[n];
        y2[n] = x2[n] + 0.25 * ac * x2[n] * x2[n];
        z[n] = y1[n] - y2[n];
      }
      const bpfOut = applyBandPassFilter(z, fs, fc, Math.max(fm * 2.5, 25));
      for (let n = 0; n < sampleCount; n++) {
        modSamples[n] = bpfOut[n];
        envelopeOrPhase[n] = ac * mSig[n];
      }
      intermediates['mod_nl_x1'] = {
        samples: x1,
        time,
        fs,
        metadata: {
          id: 'mod_nl_x1',
          label: 'Upper Summer x₁(t) = cos(ω_c t) + m(t)',
          equation: 'x₁(t) = cos(ω_c t) + m(t)',
          units: 'V',
          domainHint: 'passband',
        },
      };
      intermediates['mod_nl_x2'] = {
        samples: x2,
        time,
        fs,
        metadata: {
          id: 'mod_nl_x2',
          label: 'Lower Summer x₂(t) = cos(ω_c t) - m(t)',
          equation: 'x₂(t) = cos(ω_c t) - m(t)',
          units: 'V',
          domainHint: 'passband',
        },
      };
      intermediates['mod_nl_z'] = {
        samples: z,
        time,
        fs,
        metadata: {
          id: 'mod_nl_z',
          label: 'Differential NL Output z(t) = y₁(t) - y₂(t)',
          equation: 'z(t) = 2m(t) + 4b·m(t)cos(ω_c t)',
          units: 'V',
          domainHint: 'passband',
        },
      };
    }
    equation = `s_DSB(t) = ${ac.toFixed(2)}·m(t)·cos(2π·${fc.toFixed(0)}t)`;
    theoreticalBandwidthHz = 2 * fm;
  } else if (modulationType === 'SSB') {
    const isUsb = ssbSideband === 'USB';
    if (modulatorArch === 'ssb-filter') {
      const dsb = new Float64Array(sampleCount);
      for (let n = 0; n < sampleCount; n++) {
        dsb[n] = ac * mSig[n] * Math.cos(2 * Math.PI * fc * time[n] + phiC);
      }
      const center = isUsb ? fc + fm * 1.5 : Math.max(10, fc - fm * 1.5);
      const ssbFiltered = applyBandPassFilter(dsb, fs, center, Math.max(fm * 1.4, 15));
      for (let n = 0; n < sampleCount; n++) {
        modSamples[n] = ssbFiltered[n];
        envelopeOrPhase[n] = 0.5 * ac * Math.abs(mSig[n]);
      }
      intermediates['mod_ssb_dsb'] = {
        samples: dsb,
        time,
        fs,
        metadata: {
          id: 'mod_ssb_dsb',
          label: 'Node A: Pre-Filter DSB-SC Signal',
          equation: 's_A(t) = A_c m(t) cos(2πf_c t)',
          units: 'V',
          domainHint: 'passband',
          carrierFreqHz: fc,
        },
      };
    } else if (modulatorArch === 'ssb-weaver') {
      const fSub = Math.max(5, fm * 0.6);
      const sI = new Float64Array(sampleCount);
      const sQ = new Float64Array(sampleCount);
      for (let n = 0; n < sampleCount; n++) {
        const arg0 = 2 * Math.PI * fSub * time[n];
        sI[n] = mSig[n] * Math.cos(arg0);
        sQ[n] = mSig[n] * Math.sin(arg0);
      }
      const sILpf = applyLowPassFilter(sI, fs, Math.max(fm * 1.1, 15));
      const sQLpf = applyLowPassFilter(sQ, fs, Math.max(fm * 1.1, 15));
      const fRf = isUsb ? fc + fSub : Math.max(10, fc - fSub);
      for (let n = 0; n < sampleCount; n++) {
        const argRf = 2 * Math.PI * fRf * time[n] + phiC;
        modSamples[n] = ac * (sILpf[n] * Math.cos(argRf) + (isUsb ? 1 : -1) * sQLpf[n] * Math.sin(argRf));
        envelopeOrPhase[n] = 0.5 * ac * Math.max(peakMsg, 0.1);
      }
      intermediates['mod_weaver_i'] = {
        samples: sILpf,
        time,
        fs,
        metadata: {
          id: 'mod_weaver_i',
          label: 'Weaver In-Phase LPF Branch',
          equation: 'LPF{m(t) cos(2πf_0 t)}',
          units: 'V',
          domainHint: 'baseband',
        },
      };
      intermediates['mod_weaver_q'] = {
        samples: sQLpf,
        time,
        fs,
        metadata: {
          id: 'mod_weaver_q',
          label: 'Weaver Quadrature LPF Branch',
          equation: 'LPF{m(t) sin(2πf_0 t)}',
          units: 'V',
          domainHint: 'baseband',
        },
      };
    } else {
      // Hartley Phase-Shift Method
      const mh = hilbertTransform(mSig);
      const upper = new Float64Array(sampleCount);
      const lower = new Float64Array(sampleCount);
      const sign = isUsb ? -1 : 1;
      for (let n = 0; n < sampleCount; n++) {
        const arg = 2 * Math.PI * fc * time[n] + phiC;
        upper[n] = 0.5 * ac * mSig[n] * Math.cos(arg);
        lower[n] = 0.5 * ac * mh[n] * Math.sin(arg);
        modSamples[n] = upper[n] + sign * lower[n];
        envelopeOrPhase[n] = 0.5 * ac * Math.hypot(mSig[n], mh[n]);
      }
      intermediates['mod_hilbert'] = {
        samples: mh,
        time,
        fs,
        metadata: {
          id: 'mod_hilbert',
          label: 'Hilbert Transform m_h(t)',
          equation: 'm_h(t) = H{m(t)}  (-90° wideband shift)',
          units: 'V',
          domainHint: 'baseband',
        },
      };
      intermediates['mod_hartley_upper'] = {
        samples: upper,
        time,
        fs,
        metadata: {
          id: 'mod_hartley_upper',
          label: 'Upper Branch ½A_c m(t)cos(ω_c t)',
          equation: '½A_c m(t) cos(ω_c t)',
          units: 'V',
          domainHint: 'passband',
        },
      };
      intermediates['mod_hartley_lower'] = {
        samples: lower,
        time,
        fs,
        metadata: {
          id: 'mod_hartley_lower',
          label: 'Lower Branch ½A_c m_h(t)sin(ω_c t)',
          equation: '½A_c m_h(t) sin(ω_c t)',
          units: 'V',
          domainHint: 'passband',
        },
      };
    }
    equation = `s_SSB(${ssbSideband}) = ½A_c[m(t)cos(ω_c t) ${ssbSideband === 'USB' ? '-' : '+'} m_h(t)sin(ω_c t)]`;
    theoreticalBandwidthHz = fm;
  } else if (modulationType === 'VSB') {
    const dsb = new Float64Array(sampleCount);
    for (let n = 0; n < sampleCount; n++) {
      dsb[n] = ac * mSig[n] * Math.cos(2 * Math.PI * fc * time[n] + phiC);
    }
    // Asymmetric vestigial filter passing USB + 25% vestige of LSB
    const center = fc + 0.35 * fm;
    const vsbFiltered = applyBandPassFilter(dsb, fs, center, Math.max(fm * 0.95, 18));
    for (let n = 0; n < sampleCount; n++) {
      modSamples[n] = vsbFiltered[n];
      envelopeOrPhase[n] = ac * Math.abs(mSig[n]);
    }
    intermediates['mod_vsb_dsb'] = {
      samples: dsb,
      time,
      fs,
      metadata: {
        id: 'mod_vsb_dsb',
        label: 'Product Modulator DSB-SC Output',
        equation: 's_DSB(t) = A_c m(t) cos(2πf_c t)',
        units: 'V',
        domainHint: 'passband',
        carrierFreqHz: fc,
      },
    };
    equation = `s_VSB(t) = H_VSB{A_c m(t) cos(2π·${fc.toFixed(0)}t)}`;
    theoreticalBandwidthHz = 1.25 * fm;
  } else if (modulationType === 'FM') {
    const integralM = new Float64Array(sampleCount);
    let acc = 0;
    const dt = 1 / fs;
    for (let n = 0; n < sampleCount; n++) {
      acc += mSig[n] * dt;
      integralM[n] = acc;
      const instPhase = 2 * Math.PI * fc * time[n] + phiC + 2 * Math.PI * deltaF * acc;
      modSamples[n] = ac * Math.cos(instPhase);
      envelopeOrPhase[n] = fc + deltaF * mSig[n]; // instantaneous frequency
    }

    intermediates['mod_fm_integral'] = {
      samples: integralM,
      time,
      fs,
      metadata: {
        id: 'mod_fm_integral',
        label: 'Integrator Output ∫m(τ)dτ',
        equation: 'a(t) = ∫₀ᵗ m_n(τ) dτ',
        units: 'V·s',
        domainHint: 'baseband',
      },
    };

    if (modulatorArch === 'fm-armstrong') {
      // Show NBFM intermediate stage before frequency multiplication
      const nbfm = new Float64Array(sampleCount);
      const betaNarrow = Math.min(0.25, fmBeta);
      for (let n = 0; n < sampleCount; n++) {
        const scale = betaNarrow / Math.max(fmBeta, 1e-6);
        const thetaNarrow = 2 * Math.PI * deltaF * integralM[n] * scale;
        nbfm[n] = ac * (Math.cos(2 * Math.PI * fc * time[n]) - thetaNarrow * Math.sin(2 * Math.PI * fc * time[n]));
      }
      intermediates['mod_fm_nbfm'] = {
        samples: nbfm,
        time,
        fs,
        metadata: {
          id: 'mod_fm_nbfm',
          label: 'Armstrong NBFM Stage (Before ×64 / ×48 Multipliers)',
          equation: 's_NBFM(t) = A_c cos(ω_c t) - A_c·β_nb·a(t)sin(ω_c t)',
          units: 'V',
          domainHint: 'passband',
          carrierFreqHz: fc,
        },
      };
    }

    equation = `s_FM(t) = ${ac.toFixed(2)} cos(2π·${fc.toFixed(0)}t + 2π·${deltaF.toFixed(1)}∫m(τ)dτ)  [β=${fmBeta.toFixed(2)}]`;
    carsonBandwidthHz = 2 * (deltaF * Math.max(peakMsg, 1e-6) + fm);
    theoreticalBandwidthHz = carsonBandwidthHz;
  } else if (modulationType === 'PM') {
    const phaseDev = new Float64Array(sampleCount);
    for (let n = 0; n < sampleCount; n++) {
      const dphi = kp * mSig[n];
      phaseDev[n] = dphi;
      modSamples[n] = ac * Math.cos(2 * Math.PI * fc * time[n] + phiC + dphi);
      envelopeOrPhase[n] = dphi;
    }
    intermediates['mod_pm_phase'] = {
      samples: phaseDev,
      time,
      fs,
      metadata: {
        id: 'mod_pm_phase',
        label: 'Phase Deviation Δφ(t) = k_p · m(t)',
        equation: `Δφ(t) = ${kp.toFixed(2)} · m(t)  [Δφ_max = ${pmDeltaPhi.toFixed(2)} rad]`,
        units: 'rad',
        domainHint: 'baseband',
      },
    };
    equation = `s_PM(t) = ${ac.toFixed(2)} cos(2π·${fc.toFixed(0)}t + ${kp.toFixed(2)}·m(t))`;
    carsonBandwidthHz = 2 * (pmDeltaPhi + 1) * fm;
    theoreticalBandwidthHz = carsonBandwidthHz;
  } else {
    // Digital Modulation Architecture: ASK, FSK, BPSK, DPSK, QPSK (and PSK alias), 16-QAM
    const activeBits =
      params.customDigitalBits && params.customDigitalBits.length >= 4
        ? params.customDigitalBits
        : PRBS_BITS;
    const safeBitRate = Math.max(10, Math.min(fc * 0.5, bitRateBps));
    const samplesPerBit = Math.max(4, Math.round(fs / safeBitRate));
    const basebandDigital = new Float64Array(sampleCount);
    iqConstellation = [];

    if (modulationType === 'ASK') {
      for (let n = 0; n < sampleCount; n++) {
        const bitIdx = Math.floor(n / samplesPerBit) % activeBits.length;
        const bit = activeBits[bitIdx];
        basebandDigital[n] = bit;
        const amp = bit === 1 ? ac : 0.15 * ac;
        modSamples[n] = amp * Math.cos(2 * Math.PI * fc * time[n] + phiC);
        envelopeOrPhase[n] = amp;
      }
      iqConstellation = [
        { i: 0.15 * ac, q: 0, symbol: '0' },
        { i: ac, q: 0, symbol: '1' },
      ];
      equation = `s_ASK(t) = A_k cos(2π·${fc.toFixed(0)}t),  A_k ∈ {0.15A_c, A_c}`;
      theoreticalBandwidthHz = 2 * safeBitRate;
    } else if (modulationType === 'FSK') {
      const fDev = Math.max(20, deltaF);
      let phase = phiC;
      for (let n = 0; n < sampleCount; n++) {
        const bitIdx = Math.floor(n / samplesPerBit) % activeBits.length;
        const bit = activeBits[bitIdx];
        const sym = bit === 1 ? 1 : -1;
        basebandDigital[n] = sym;
        const instF = fc + sym * fDev;
        phase += (2 * Math.PI * instF) / fs;
        modSamples[n] = ac * Math.cos(phase);
        envelopeOrPhase[n] = instF;
      }
      iqConstellation = [
        { i: ac, q: 0, symbol: 'f₁ (1)' },
        { i: 0, q: ac, symbol: 'f₀ (0)' },
      ];
      equation = `s_FSK(t) = ${ac.toFixed(2)} cos(2π(f_c ± ${fDev.toFixed(0)})t)`;
      theoreticalBandwidthHz = 2 * (fDev + safeBitRate);
    } else if (modulationType === 'DPSK') {
      // Differential Phase-Shift Keying: bit=1 toggles phase by 180 deg, bit=0 holds phase
      const diffEncoded: number[] = [];
      let prev = 1;
      for (let k = 0; k < activeBits.length; k++) {
        prev = activeBits[k] === 1 ? -prev : prev;
        diffEncoded.push(prev);
      }
      for (let n = 0; n < sampleCount; n++) {
        const bitIdx = Math.floor(n / samplesPerBit) % diffEncoded.length;
        const polar = diffEncoded[bitIdx];
        basebandDigital[n] = polar;
        const arg = 2 * Math.PI * fc * time[n] + phiC;
        modSamples[n] = ac * polar * Math.cos(arg);
        envelopeOrPhase[n] = polar > 0 ? 0 : Math.PI;
      }
      iqConstellation = [
        { i: -ac, q: 0, symbol: 'Δφ=180° (1)' },
        { i: ac, q: 0, symbol: 'Δφ=0° (0)' },
      ];
      equation = `s_DPSK(t) = d_k·${ac.toFixed(2)} cos(2π·${fc.toFixed(0)}t),  d_k = d_{k-1} ⊕ b_k`;
      theoreticalBandwidthHz = 2 * safeBitRate;
    } else if (modulationType === 'BPSK') {
      for (let n = 0; n < sampleCount; n++) {
        const bitIdx = Math.floor(n / samplesPerBit) % activeBits.length;
        const bit = activeBits[bitIdx];
        const polar = bit === 1 ? 1 : -1;
        basebandDigital[n] = polar;
        const arg = 2 * Math.PI * fc * time[n] + phiC;
        modSamples[n] = ac * polar * Math.cos(arg);
        envelopeOrPhase[n] = bit === 1 ? 0 : Math.PI;
      }
      iqConstellation = [
        { i: -ac, q: 0, symbol: '0 (-A_c)' },
        { i: ac, q: 0, symbol: '1 (+A_c)' },
      ];
      equation = `s_BPSK(t) = ±${ac.toFixed(2)} cos(2π·${fc.toFixed(0)}t)`;
      theoreticalBandwidthHz = 2 * safeBitRate;
    } else if (modulationType === 'QPSK' || modulationType === 'PSK') {
      // QPSK (2 bits per symbol)
      const samplesPerSym = samplesPerBit * 2;
      const map = [
        { i: 1, q: 1, s: '00' },
        { i: -1, q: 1, s: '01' },
        { i: -1, q: -1, s: '11' },
        { i: 1, q: -1, s: '10' },
      ];
      const norm = 1 / Math.SQRT2;
      for (let n = 0; n < sampleCount; n++) {
        const symIdx = Math.floor(n / samplesPerSym) % Math.max(1, Math.floor(activeBits.length / 2));
        const b0 = activeBits[(symIdx * 2) % activeBits.length];
        const b1 = activeBits[(symIdx * 2 + 1) % activeBits.length];
        const pt = map[b0 * 2 + b1];
        basebandDigital[n] = pt.i;
        const arg = 2 * Math.PI * fc * time[n] + phiC;
        modSamples[n] = ac * norm * (pt.i * Math.cos(arg) - pt.q * Math.sin(arg));
        envelopeOrPhase[n] = Math.atan2(pt.q, pt.i);
      }
      iqConstellation = map.map((p) => ({ i: ac * norm * p.i, q: ac * norm * p.q, symbol: p.s }));
      equation = `s_QPSK(t) = A_c/√2 [I_k cos(ω_c t) - Q_k sin(ω_c t)]`;
      theoreticalBandwidthHz = safeBitRate;
    } else {
      // 16-QAM (4 bits per symbol)
      const samplesPerSym = samplesPerBit * 4;
      const levels = [-3, -1, 1, 3];
      const norm = 1 / Math.sqrt(10);
      for (let n = 0; n < sampleCount; n++) {
        const symIdx = Math.floor(n / samplesPerSym) % Math.max(1, Math.floor(activeBits.length / 4));
        const iIdx = activeBits[(symIdx * 4) % activeBits.length] * 2 + activeBits[(symIdx * 4 + 1) % activeBits.length];
        const qIdx = activeBits[(symIdx * 4 + 2) % activeBits.length] * 2 + activeBits[(symIdx * 4 + 3) % activeBits.length];
        const iVal = levels[iIdx] * norm;
        const qVal = levels[qIdx] * norm;
        basebandDigital[n] = iVal;
        const arg = 2 * Math.PI * fc * time[n] + phiC;
        modSamples[n] = ac * (iVal * Math.cos(arg) - qVal * Math.sin(arg));
        envelopeOrPhase[n] = Math.hypot(iVal, qVal) * ac;
      }
      iqConstellation = [];
      for (const iv of levels) {
        for (const qv of levels) {
          iqConstellation.push({ i: ac * iv * norm, q: ac * qv * norm });
        }
      }
      equation = `s_16QAM(t) = A_c [I_k cos(ω_c t) - Q_k sin(ω_c t)],  I_k,Q_k ∈ {±1, ±3}/√10`;
      theoreticalBandwidthHz = safeBitRate / 2;
    }

    intermediates['mod_digital_bb'] = {
      samples: basebandDigital,
      time,
      fs,
      metadata: {
        id: 'mod_digital_bb',
        label: 'Digital Symbol Stream (PRBS)',
        equation: `R_b = ${safeBitRate.toFixed(0)} bps`,
        units: 'V',
        domainHint: 'digital',
      },
    };
  }

  const isDigital =
    modulationType === 'ASK' ||
    modulationType === 'FSK' ||
    modulationType === 'BPSK' ||
    modulationType === 'DPSK' ||
    modulationType === 'QPSK' ||
    modulationType === 'PSK' ||
    modulationType === 'QAM';

  const modulated: SignalData = {
    samples: modSamples,
    time,
    fs,
    referenceSamples: modulationType === 'AM' || modulationType === 'DSB-LC' ? envelopeOrPhase : undefined,
    referenceLabel:
      modulationType === 'AM' || modulationType === 'DSB-LC' ? 'AM Envelope A_c[1 + μ m(t)]' : undefined,
    iqConstellation,
    metadata: {
      id: 's_mod',
      label: `${modulationType} Modulated Signal s(t)`,
      equation,
      units: 'V',
      domainHint: isDigital ? 'digital' : 'passband',
      carrierFreqHz: actualCarrierHz,
      messageFreqHz: fm,
      bandwidthHz: theoreticalBandwidthHz,
      notes: carrierModel.usesEquivalentModel ? carrierModel.modelLabel : undefined,
      modulationIndex:
        modulationType === 'AM' || modulationType === 'DSB-LC'
          ? effectiveMu
          : modulationType === 'FM'
            ? fmBeta
            : pmDeltaPhi,
    },
  };

  return {
    modulated,
    carrier,
    intermediates,
    envelopeOrPhase,
    theoreticalBandwidthHz,
    carsonBandwidthHz,
    amModulationIndex: effectiveMu,
    isOvermodulated,
    fmBeta,
    pmDeltaPhi,
    amPowerEfficiencyPct,
  };
}
