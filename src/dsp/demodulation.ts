import { resolveEquivalentCarrierModel } from '../utils/frequencyUnits';
import {
  applyBandPassFilter,
  applyDeEmphasis,
  applyLowPassFilter,
  hilbertTransform,
  removeDcOffset,
} from './signals';
import type { SignalData, SimulationParams } from './types';

export interface DemodulationOutput {
  recovered: SignalData;
  intermediates: Record<string, SignalData>;
  costasPhaseErrorDeg: number;
  reconstructionRmse: number;
  reconstructionCorrelation: number;
  postDetectionSnrDb: number;
}

function normalizeAndAlign(recovered: Float64Array, original: Float64Array): {
  scaled: Float64Array;
  rmse: number;
  correlation: number;
  snrDb: number;
} {
  const n = Math.min(recovered.length, original.length);
  const recClean = removeDcOffset(recovered);
  const origClean = removeDcOffset(original);

  let num = 0;
  let denRec = 0;
  let denOrig = 0;
  for (let i = 0; i < n; i++) {
    num += recClean[i] * origClean[i];
    denRec += recClean[i] * recClean[i];
    denOrig += origClean[i] * origClean[i];
  }

  const corr = num / Math.max(1e-12, Math.sqrt(denRec * denOrig));
  // Scale recovered signal to match original amplitude scale for clean visual overlay
  const origRms = Math.sqrt(denOrig / Math.max(1, n));
  const recRms = Math.sqrt(denRec / Math.max(1, n));
  const scale = recRms > 1e-8 ? origRms / recRms : 1;

  const scaled = new Float64Array(n);
  let errPow = 0;
  for (let i = 0; i < n; i++) {
    scaled[i] = recClean[i] * scale;
    const diff = scaled[i] - origClean[i];
    errPow += diff * diff;
  }
  const mse = errPow / Math.max(1, n);
  const rmse = Math.sqrt(mse);
  const sigPow = denOrig / Math.max(1, n);
  const snrDb = 10 * Math.log10(Math.max(sigPow, 1e-12) / Math.max(mse, 1e-12));

  return {
    scaled,
    rmse,
    correlation: Math.max(-1, Math.min(1, corr)),
    snrDb: Math.max(-20, Math.min(60, snrDb)),
  };
}

export function runDemodulation(
  rxSignal: SignalData,
  originalMessage: SignalData,
  params: SimulationParams
): DemodulationOutput {
  const fs = rxSignal.fs;
  const n = rxSignal.samples.length;
  const time = rxSignal.time;
  const actualCarrierHz = params.actualCarrierFreqHz ?? params.carrierFrequency;
  const fc = resolveEquivalentCarrierModel(actualCarrierHz, params.messageFrequency, fs).effectiveSimCarrierHz;
  const fm = params.messageFrequency;
  const lpfCut = Math.max(fm * 1.6, params.lpfCutoffHz);
  const loPhaseRad = (params.loPhaseErrorDeg * Math.PI) / 180;
  const loFreq = fc + params.loFreqOffsetHz;

  const intermediates: Record<string, SignalData> = {};
  let rawOut: Float64Array = new Float64Array(n);
  let costasPhaseErrorDeg = params.loPhaseErrorDeg;
  let equation = '';

  const activeArch = params.matchTxModulation
    ? (() => {
        switch (params.modulationType) {
          case 'AM':
          case 'DSB-LC':
            return params.demodulatorArch.startsWith('am-') ? params.demodulatorArch : 'am-envelope';
          case 'DSB-SC':
            return params.demodulatorArch.startsWith('dsb-') ? params.demodulatorArch : 'dsb-costas';
          case 'SSB':
            return 'ssb-coherent';
          case 'VSB':
            return 'vsb-coherent';
          case 'FM':
            return params.demodulatorArch.startsWith('fm-') ? params.demodulatorArch : 'fm-pll';
          case 'PM':
            return params.demodulatorArch.startsWith('pm-') ? params.demodulatorArch : 'pm-phase-detector';
          case 'ASK':
            return 'digital-ask-demod';
          case 'FSK':
            return 'digital-fsk-demod';
          case 'BPSK':
          case 'PSK':
            return 'digital-bpsk-demod';
          case 'DPSK':
            return 'digital-dpsk-demod';
          case 'QPSK':
            return 'digital-qpsk-demod';
          case 'QAM':
            return 'digital-qam-demod';
          default:
            return 'digital-coherent';
        }
      })()
    : params.demodulatorArch;

  // Pre-calculate RF + AGC front-end amplified signal
  const rfGainLin = Math.pow(10, params.rfGainDb / 20);
  const rxRms = Math.sqrt(
    rxSignal.samples.reduce((acc, v) => acc + v * v, 0) / Math.max(1, n)
  ) || 1;
  const agcScale = params.agcEnabled ? 1 / Math.max(rxRms * Math.SQRT2, 1e-4) : Math.min(50, rfGainLin * 0.1);
  const rxFront = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    rxFront[i] = rxSignal.samples[i] * agcScale;
  }

  intermediates['rx_rf_amp'] = {
    samples: rxFront,
    time,
    fs,
    metadata: {
      id: 'rx_rf_amp',
      label: params.agcEnabled ? 'RF Amplifier + AGC Output' : 'RF Amplifier Output',
      equation: params.agcEnabled
        ? 'v_RF(t) = AGC{G_RF · r(t)}'
        : `v_RF(t) = G_RF · r(t)  [${params.rfGainDb.toFixed(0)} dB]`,
      units: 'V',
      domainHint: 'passband',
      carrierFreqHz: fc,
    },
  };

  // Optional Superheterodyne IF Mixer stage for visualization
  if (params.superhetEnabled) {
    const fLoSuper = fc + params.ifFreqHz;
    const mixedIf = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      mixedIf[i] = 2 * rxFront[i] * Math.cos(2 * Math.PI * fLoSuper * time[i]);
    }
    const ifFiltered = applyBandPassFilter(mixedIf, fs, params.ifFreqHz, Math.max(fm * 3, 40));
    intermediates['rx_if_stage'] = {
      samples: ifFiltered,
      time,
      fs,
      metadata: {
        id: 'rx_if_stage',
        label: `Superheterodyne IF Stage (f_IF = ${params.ifFreqHz.toFixed(0)} Hz)`,
        equation: `v_IF(t) = BPF{r(t) · cos(2π(f_c + f_IF)t)}`,
        units: 'V',
        domainHint: 'passband',
        carrierFreqHz: params.ifFreqHz,
      },
    };
  }

  if (activeArch === 'am-envelope') {
    // Half-wave diode rectifier + RC discharge network
    const rectified = new Float64Array(n);
    const envelope = new Float64Array(n);
    const dt = 1 / fs;
    const rcSec = Math.max(0.0005, params.rcTimeConstantMs / 1000);
    const decayFactor = Math.exp(-dt / rcSec);

    let capVoltage = 0;
    for (let i = 0; i < n; i++) {
      const vin = rxFront[i];
      rectified[i] = vin > 0 ? vin : 0;
      if (vin > capVoltage) {
        capVoltage = vin;
      } else {
        capVoltage *= decayFactor;
      }
      envelope[i] = capVoltage;
    }

    const dcBlocked = removeDcOffset(applyLowPassFilter(envelope, fs, lpfCut));
    rawOut = dcBlocked;
    equation = `m̂(t) = DC_Block{RC_Envelope{max(0, r(t))}}  [τ = ${params.rcTimeConstantMs.toFixed(1)} ms]`;

    intermediates['demod_diode'] = {
      samples: rectified,
      time,
      fs,
      metadata: {
        id: 'demod_diode',
        label: 'Diode Rectifier Output',
        equation: 'v_D(t) = max(0, r(t))',
        units: 'V',
        domainHint: 'passband',
      },
    };
    intermediates['demod_rc_env'] = {
      samples: envelope,
      time,
      fs,
      metadata: {
        id: 'demod_rc_env',
        label: 'RC Tank Envelope Output',
        equation: `v_RC(t)  [τ = R·C = ${params.rcTimeConstantMs.toFixed(1)} ms]`,
        units: 'V',
        domainHint: 'baseband',
      },
    };
  } else if (activeArch === 'am-square-law') {
    const squared = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      squared[i] = rxFront[i] * rxFront[i];
    }
    rawOut = removeDcOffset(applyLowPassFilter(squared, fs, lpfCut));
    equation = 'm̂(t) = DC_Block{LPF{r²(t)}}';
    intermediates['demod_squared'] = {
      samples: squared,
      time,
      fs,
      metadata: {
        id: 'demod_squared',
        label: 'Square-Law Detector Output r²(t)',
        equation: 'v_sq(t) = [r(t)]²',
        units: 'V²',
        domainHint: 'baseband',
      },
    };
  } else if (
    activeArch === 'am-synchronous' ||
    activeArch === 'dsb-coherent' ||
    activeArch === 'ssb-coherent' ||
    activeArch === 'vsb-coherent'
  ) {
    const mixed = new Float64Array(n);
    const loWave = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      loWave[i] = Math.cos(2 * Math.PI * loFreq * time[i] + loPhaseRad);
      mixed[i] = 2 * rxFront[i] * loWave[i];
    }
    rawOut = removeDcOffset(applyLowPassFilter(mixed, fs, lpfCut));
    equation = `m̂(t) = LPF{2·r(t)·cos(2π·${loFreq.toFixed(1)}t + ${params.loPhaseErrorDeg.toFixed(1)}°)}`;

    intermediates['rx_lo'] = {
      samples: loWave,
      time,
      fs,
      metadata: {
        id: 'rx_lo',
        label: 'Receiver Local Oscillator c_LO(t)',
        equation: `c_LO(t) = cos(2π·${loFreq.toFixed(1)}t + ${params.loPhaseErrorDeg.toFixed(1)}°)`,
        units: 'V',
        domainHint: 'passband',
        carrierFreqHz: loFreq,
      },
    };
    intermediates['demod_product'] = {
      samples: mixed,
      time,
      fs,
      metadata: {
        id: 'demod_product',
        label: 'Product Modulator / Mixer Output v(t)',
        equation: `v(t) = 2·r(t)·cos(2πf_LO t + Δφ)`,
        units: 'V',
        domainHint: 'passband',
      },
    };
  } else if (activeArch === 'dsb-costas') {
    // Real closed-loop Costas Loop I/Q tracking simulation
    const uI = new Float64Array(n);
    const uQ = new Float64Array(n);
    const ud = new Float64Array(n);
    const uf = new Float64Array(n);
    const uo1 = new Float64Array(n);
    const uo2 = new Float64Array(n);

    const dt = 1 / fs;
    const wn = 2 * Math.PI * Math.max(5, params.pllLoopBandwidthHz);
    const alphaLpf = dt / (1 / (2 * Math.PI * lpfCut) + dt);
    const kpLoop = 2 * 0.707 * wn;
    const kiLoop = wn * wn;

    let vcoPhase = loPhaseRad;
    let integratorState = 2 * Math.PI * params.loFreqOffsetHz;
    let iLpf = 0;
    let qLpf = 0;
    let finalErrRad = 0;

    for (let i = 0; i < n; i++) {
      const arg = 2 * Math.PI * fc * time[i] + vcoPhase;
      const cosVco = Math.cos(arg);
      const sinVco = -Math.sin(arg); // 90° phase shifter
      uo1[i] = cosVco;
      uo2[i] = sinVco;

      const mixI = 2 * rxFront[i] * cosVco;
      const mixQ = 2 * rxFront[i] * sinVco;

      iLpf += alphaLpf * (mixI - iLpf);
      qLpf += alphaLpf * (mixQ - qLpf);

      uI[i] = iLpf;
      uQ[i] = qLpf;

      // Phase discriminator multiplier u_d = u_I * u_Q
      const err = iLpf * qLpf;
      ud[i] = err;

      // PI Loop Filter
      integratorState += kiLoop * err * dt;
      const ctrl = kpLoop * err + integratorState;
      uf[i] = ctrl;

      // Update VCO phase
      vcoPhase += ctrl * dt;
      if (i > n * 0.75) {
        finalErrRad += Math.abs(vcoPhase % (2 * Math.PI));
      }
    }

    costasPhaseErrorDeg =
      ((finalErrRad / Math.max(1, n * 0.25)) * 180) / Math.PI;
    if (costasPhaseErrorDeg > 180) costasPhaseErrorDeg = Math.abs(360 - costasPhaseErrorDeg);

    rawOut = removeDcOffset(uI);
    equation = `Costas Loop: u_I(t) = LPF{r(t)cos(θ_VCO)},  dθ/dt = LF{u_I(t)·u_Q(t)}`;

    intermediates['costas_ui'] = {
      samples: uI,
      time,
      fs,
      metadata: {
        id: 'costas_ui',
        label: 'In-Phase LPF Output u_I(t) (Demodulated Data)',
        equation: 'u_I(t) = LPF{r(t) · u_o1(t)}',
        units: 'V',
        domainHint: 'baseband',
      },
    };
    intermediates['costas_uq'] = {
      samples: uQ,
      time,
      fs,
      metadata: {
        id: 'costas_uq',
        label: 'Quadrature LPF Output u_Q(t)',
        equation: 'u_Q(t) = LPF{r(t) · u_o2(t)}',
        units: 'V',
        domainHint: 'baseband',
      },
    };
    intermediates['costas_ud'] = {
      samples: ud,
      time,
      fs,
      metadata: {
        id: 'costas_ud',
        label: 'Phase Discriminator Output u_d(t) = u_I · u_Q',
        equation: 'u_d(t) = u_I(t) · u_Q(t) ∝ sin(2Δθ)',
        units: 'V²',
        domainHint: 'control',
      },
    };
    intermediates['costas_uf'] = {
      samples: uf,
      time,
      fs,
      metadata: {
        id: 'costas_uf',
        label: 'Loop Filter Control Voltage u_f(t)',
        equation: 'u_f(t) = LF{u_d(t)} -> VCO',
        units: 'rad/s',
        domainHint: 'control',
      },
    };
  } else if (
    activeArch === 'fm-slope' ||
    activeArch === 'fm-balanced-slope' ||
    activeArch === 'fm-foster-seeley' ||
    activeArch === 'fm-ratio'
  ) {
    // Frequency-to-AM slope conversion via bandpass derivative + envelope extraction
    const fmToAm = new Float64Array(n);
    const dt = 1 / fs;
    for (let i = 1; i < n; i++) {
      fmToAm[i] = (rxFront[i] - rxFront[i - 1]) / (2 * Math.PI * Math.max(fc, 1) * dt);
    }
    fmToAm[0] = fmToAm[1] ?? 0;

    // Envelope of differentiated signal
    const hilb = hilbertTransform(fmToAm);
    const env = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      env[i] = Math.hypot(fmToAm[i], hilb[i]);
    }
    let out = removeDcOffset(applyLowPassFilter(env, fs, lpfCut));
    if (params.deEmphasisEnabled) {
      out = applyDeEmphasis(out, fs, 40);
    }
    rawOut = out;
    equation = `m̂(t) = LPF{Envelope{d/dt[r(t)]}}  (${activeArch.replace('fm-', '').toUpperCase()})`;

    intermediates['fm_to_am'] = {
      samples: fmToAm,
      time,
      fs,
      metadata: {
        id: 'fm_to_am',
        label: 'FM-to-AM Discriminator Output',
        equation: 'v_AM(t) ≈ (1/ω_c) · d/dt[r(t)]',
        units: 'V',
        domainHint: 'passband',
      },
    };
    intermediates['demod_env'] = {
      samples: env,
      time,
      fs,
      metadata: {
        id: 'demod_env',
        label: 'Envelope Detector Output',
        equation: 'e(t) = |v_AM(t) + j·H{v_AM(t)}|',
        units: 'V',
        domainHint: 'baseband',
      },
    };
  } else if (activeArch === 'fm-zero-crossing') {
    // Zero-crossing detector -> fixed-width pulse train -> LPF -> DC block
    const pulses = new Float64Array(n);
    const pulseWidthSamples = Math.max(1, Math.round(fs / (4 * Math.max(fc, 20))));
    let pulseCountdown = 0;
    for (let i = 1; i < n; i++) {
      if (rxFront[i - 1] < 0 && rxFront[i] >= 0) {
        pulseCountdown = pulseWidthSamples;
      }
      if (pulseCountdown > 0) {
        pulses[i] = 1;
        pulseCountdown--;
      } else {
        pulses[i] = 0;
      }
    }
    let out = removeDcOffset(applyLowPassFilter(pulses, fs, lpfCut));
    if (params.deEmphasisEnabled) out = applyDeEmphasis(out, fs, 40);
    rawOut = out;
    equation = 'm̂(t) = DC_Block{LPF{ZeroCrossing_Pulses(r(t))}}';
    intermediates['fm_zc_pulses'] = {
      samples: pulses,
      time,
      fs,
      metadata: {
        id: 'fm_zc_pulses',
        label: 'Zero-Crossing Pulse Generator Output',
        equation: 'p(t) = ∑ rect((t - t_k)/τ)',
        units: 'V',
        domainHint: 'digital',
      },
    };
  } else if (activeArch === 'fm-pll' || activeArch === 'pm-pll') {
    // Closed-loop PLL FM/PM Demodulator
    const dt = 1 / fs;
    const pdOut = new Float64Array(n);
    const vcoOut = new Float64Array(n);
    const vCtrl = new Float64Array(n);

    const wn = 2 * Math.PI * Math.max(25, Math.max(params.pllLoopBandwidthHz, fm * 3));
    const kpPll = 2 * 0.707 * wn;
    const kiPll = wn * wn;

    let vcoPhase = 0;
    let integ = 0;
    let lpfErr = 0;
    const alphaErr = dt / (1 / (2 * Math.PI * Math.max(lpfCut * 1.8, fm * 3)) + dt);

    for (let i = 0; i < n; i++) {
      const vcoSin = -Math.sin(2 * Math.PI * fc * time[i] + vcoPhase);
      vcoOut[i] = vcoSin;
      const mix = 2 * rxFront[i] * vcoSin;
      lpfErr += alphaErr * (mix - lpfErr);
      pdOut[i] = lpfErr;

      integ += kiPll * lpfErr * dt;
      const vd = kpPll * lpfErr + integ;
      vCtrl[i] = vd;
      vcoPhase += vd * dt;
    }

    if (activeArch === 'pm-pll') {
      // For PM, integrate frequency error back to phase or extract vcoPhase directly
      const phaseEst = new Float64Array(n);
      let acc = 0;
      for (let i = 0; i < n; i++) {
        acc += vCtrl[i] * dt;
        phaseEst[i] = acc;
      }
      rawOut = removeDcOffset(applyLowPassFilter(phaseEst, fs, lpfCut));
      equation = 'm̂_PM(t) = ∫ V_d(t) dt / k_p';
    } else {
      let out = removeDcOffset(applyLowPassFilter(vCtrl, fs, lpfCut));
      if (params.deEmphasisEnabled) out = applyDeEmphasis(out, fs, 40);
      rawOut = out;
      equation = 'm̂_FM(t) = LPF{V_d(t)}  [PLL VCO Control Voltage]';
    }

    intermediates['pll_pd'] = {
      samples: pdOut,
      time,
      fs,
      metadata: {
        id: 'pll_pd',
        label: 'Phase Detector + LPF Error V_e(t)',
        equation: 'V_e(t) = LPF{r(t) · V_o(t)}',
        units: 'V',
        domainHint: 'control',
      },
    };
    intermediates['pll_vd'] = {
      samples: vCtrl,
      time,
      fs,
      metadata: {
        id: 'pll_vd',
        label: 'VCO Control Voltage V_d(t) (Demodulated FM)',
        equation: 'V_d(t) ∝ f_i(t) - f_c',
        units: 'rad/s',
        domainHint: 'control',
      },
    };
    intermediates['pll_vco'] = {
      samples: vcoOut,
      time,
      fs,
      metadata: {
        id: 'pll_vco',
        label: 'PLL VCO Feedback Output V_o(t)',
        equation: 'V_o(t) = -sin(2πf_c t + θ_VCO(t))',
        units: 'V',
        domainHint: 'passband',
        carrierFreqHz: fc,
      },
    };
  } else if (activeArch === 'pm-phase-detector') {
    // Analytic phase unwrapping relative to carrier 2*pi*fc*t
    const analyticIm = hilbertTransform(rxFront);
    const unwrapped = new Float64Array(n);
    let prevAngle = Math.atan2(analyticIm[0], rxFront[0]);
    let offset = 0;
    for (let i = 0; i < n; i++) {
      const ang = Math.atan2(analyticIm[i], rxFront[i]);
      let diff = ang - prevAngle;
      if (diff > Math.PI) diff -= 2 * Math.PI;
      if (diff < -Math.PI) diff += 2 * Math.PI;
      offset += diff;
      prevAngle = ang;
      unwrapped[i] = offset - 2 * Math.PI * fc * time[i];
    }
    rawOut = removeDcOffset(applyLowPassFilter(unwrapped, fs, lpfCut));
    equation = 'm̂_PM(t) = LPF{unwrap(∠r_analytic(t)) - 2πf_c t} / k_p';
  } else if (activeArch === 'digital-fsk-demod') {
    // Dual-branch BFSK coherent demodulator operating directly on rxFront:
    // Upper branch mixes with cos(2π f_c0 t), lower with cos(2π f_c1 t), LPF + comparator.
    const fSpace = Math.max(20, fc * 0.65) + params.loFreqOffsetHz;
    const fMark = Math.max(40, fc * 1.45) + params.loFreqOffsetHz;
    const m0Mix = new Float64Array(n);
    const m1Mix = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const t = time[i];
      m0Mix[i] = 2 * rxFront[i] * Math.cos(2 * Math.PI * fSpace * t + loPhaseRad);
      m1Mix[i] = 2 * rxFront[i] * Math.cos(2 * Math.PI * fMark * t + loPhaseRad);
    }
    const fskLpfCut = Math.max(params.bitRateBps * 1.5, lpfCut);
    const m0Lpf = applyLowPassFilter(m0Mix, fs, fskLpfCut);
    const m1Lpf = applyLowPassFilter(m1Mix, fs, fskLpfCut);
    const diff = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      diff[i] = m1Lpf[i] - m0Lpf[i];
    }
    rawOut = removeDcOffset(diff);
    equation = `m̂_FSK(t) = LPF{2r(t)cos(ω_c1 t)} − LPF{2r(t)cos(ω_c0 t)}`;
    intermediates['fsk_m0_lpf'] = {
      samples: m0Lpf,
      time,
      fs,
      metadata: {
        id: 'fsk_m0_lpf',
        label: 'Space Branch LPF Output m₀(t)',
        equation: `m₀(t) = LPF{2r(t)cos(2π·${fSpace.toFixed(0)}t)}`,
        units: 'V',
        domainHint: 'baseband',
      },
    };
    intermediates['fsk_m1_lpf'] = {
      samples: m1Lpf,
      time,
      fs,
      metadata: {
        id: 'fsk_m1_lpf',
        label: 'Mark Branch LPF Output m₁(t)',
        equation: `m₁(t) = LPF{2r(t)cos(2π·${fMark.toFixed(0)}t)}`,
        units: 'V',
        domainHint: 'baseband',
      },
    };
  } else if (activeArch === 'digital-ask-demod') {
    const mixed = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      mixed[i] = 2 * rxFront[i] * Math.cos(2 * Math.PI * loFreq * time[i] + loPhaseRad);
    }
    rawOut = removeDcOffset(applyLowPassFilter(mixed, fs, Math.max(params.bitRateBps * 1.5, lpfCut)));
    equation = 'm̂_ASK(t) = Comparator{LPF{2·r(t)·cos(ω_c t + Δφ)}}';
    intermediates['demod_product'] = {
      samples: mixed,
      time,
      fs,
      metadata: {
        id: 'demod_product',
        label: 'ASK Coherent Mixer Output',
        equation: '2·r(t)·cos(ω_c t + Δφ)',
        units: 'V',
        domainHint: 'passband',
      },
    };
  } else if (activeArch === 'digital-dpsk-demod') {
    const delaySamples = Math.max(1, Math.round(fs / Math.max(1, params.bitRateBps)));
    const prod = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const ref = i >= delaySamples ? rxFront[i - delaySamples] : Math.cos(2 * Math.PI * loFreq * time[i]);
      prod[i] = 2 * rxFront[i] * ref;
    }
    rawOut = removeDcOffset(applyLowPassFilter(prod, fs, Math.max(params.bitRateBps * 1.5, lpfCut)));
    equation = 'm̂_DPSK(t) = Comparator{LPF{2·r(t)·r(t − T_b)}}';
    intermediates['demod_product'] = {
      samples: prod,
      time,
      fs,
      metadata: {
        id: 'demod_product',
        label: 'DPSK Delayed Product Output',
        equation: '2·r(t)·r(t − T_b)',
        units: 'V',
        domainHint: 'passband',
      },
    };
  } else {
    // Digital Coherent I/Q Baseband Detection (BPSK / QPSK / QAM)
    const mixedI = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      mixedI[i] = 2 * rxFront[i] * Math.cos(2 * Math.PI * loFreq * time[i] + loPhaseRad);
    }
    rawOut = removeDcOffset(applyLowPassFilter(mixedI, fs, Math.max(params.bitRateBps * 1.5, lpfCut)));
    const label = activeArch === 'digital-bpsk-demod' ? 'BPSK' : activeArch === 'digital-qpsk-demod' ? 'QPSK' : activeArch === 'digital-qam-demod' ? 'QAM' : 'digital';
    equation = `m̂_${label}(t) = LPF{2·r(t)·cos(2πf_c t + Δφ)}`;
  }

  const stats = normalizeAndAlign(rawOut, originalMessage.samples);

  const recovered: SignalData = {
    samples: stats.scaled,
    time,
    fs,
    referenceSamples: originalMessage.samples,
    referenceLabel: 'Original Message m(t)',
    metadata: {
      id: 'm_recovered',
      label: 'Recovered Output Signal m̂(t)',
      equation,
      units: 'V',
      domainHint: 'baseband',
      messageFreqHz: fm,
      bandwidthHz: fm,
    },
  };

  return {
    recovered,
    intermediates,
    costasPhaseErrorDeg,
    reconstructionRmse: stats.rmse,
    reconstructionCorrelation: stats.correlation,
    postDetectionSnrDb: stats.snrDb,
  };
}
