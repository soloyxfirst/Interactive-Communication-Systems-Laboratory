import { fftInPlace, ifftInPlace, nextPowerOfTwo } from './fft';
import { applyPropagationModelToSignal } from './propagation';
import {
  DEFAULT_WIRELESS_ENV_CONFIG,
  WIRELESS_SCENARIOS,
  applyWirelessEnvToSignal,
  evaluateWirelessEnv,
  solveBirdEyePropagation,
  solveSideViewPropagation,
} from './wirelessEnvEngine';
import type { LinkBudgetResult, NoiseType, SignalData, SimulationParams } from './types';

const SPEED_OF_LIGHT = 3e8;

const CABLE_ATTENUATION_DB_PER_M: Record<string, number> = {
  'coax-rg59': 0.05,
  cat5e: 0.22,
  cat6: 0.33,
  'fiber-smf': 0.0002,
};

/**
 * Deterministic PRNG (Mulberry32) so waveforms and FFT spectra remain reproducible
 * across renders unless the user changes noise seed or parameters.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeLinkBudget(params: SimulationParams, bandwidthHz: number): LinkBudgetResult {
  const {
    channelMedium,
    distanceKm,
    rfCarrierFreqMHz,
    txPowerDbm,
    txAntennaGainDbi,
    rxAntennaGainDbi,
    rxSensitivityDbm,
    cableLengthM,
    atmosphericLossDb,
    temperatureK,
    noiseFigureDb,
  } = params;

  const safeDistanceM = Math.max(1, distanceKm * 1000);
  const freqHz = Math.max(1e5, rfCarrierFreqMHz * 1e6);

  // Friis Free-Space Path Loss: 20 log10(4 pi R f / c)
  const fsplDb =
    channelMedium === 'wireless-fspl'
      ? 20 * Math.log10((4 * Math.PI * safeDistanceM * freqHz) / SPEED_OF_LIGHT)
      : 0;

  // Guided cable attenuation: alpha(dB/m) * L(m)
  const alphaDbPerM = CABLE_ATTENUATION_DB_PER_M[channelMedium] ?? 0;
  const cableLossDb =
    channelMedium === 'wireless-fspl'
      ? alphaDbPerM * Math.max(0, cableLengthM)
      : alphaDbPerM * Math.max(1, cableLengthM);

  const miscLossDb = channelMedium === 'wireless-fspl' ? Math.max(0, atmosphericLossDb) : 0;
  const totalPathLossDb = fsplDb + cableLossDb + miscLossDb;

  const txAnt = channelMedium === 'wireless-fspl' ? txAntennaGainDbi : 0;
  const rxAnt = channelMedium === 'wireless-fspl' ? rxAntennaGainDbi : 0;

  // Master Link Budget: Pr(dBm) = Pt + Gt + Gr - L_FSPL - L_cable - L_misc
  const receivedPowerDbm = txPowerDbm + txAnt + rxAnt - totalPathLossDb;

  // Thermal Noise Floor: N = k * T * B (with -174 dBm/Hz at 290K) + Noise Figure
  const kBoltzmann = 1.380649e-23;
  const effectiveBw = Math.max(100, bandwidthHz);
  const thermalNoiseWatts = kBoltzmann * Math.max(1, temperatureK) * effectiveBw;
  const thermalNoiseFloorDbm = 10 * Math.log10(thermalNoiseWatts * 1000) + Math.max(0, noiseFigureDb);

  const linkMarginDb = receivedPowerDbm - rxSensitivityDbm;
  const isFeasible = linkMarginDb >= 0;
  const snrDb = receivedPowerDbm - thermalNoiseFloorDbm;

  // Normalized linear amplitude attenuation factor alpha in [0.05, 1.0] for waveform display
  const relativeLossDb = Math.max(0, Math.min(60, totalPathLossDb - (txAnt + rxAnt) - 60));
  const linearAttenuationAlpha =
    channelMedium === 'wireless-fspl'
      ? Math.max(0.08, Math.min(1, Math.pow(10, -relativeLossDb / 40)))
      : Math.max(0.08, Math.min(1, Math.pow(10, -cableLossDb / 20)));

  return {
    fsplDb,
    cableLossDb,
    totalPathLossDb,
    receivedPowerDbm,
    thermalNoiseFloorDbm,
    linkMarginDb,
    isFeasible,
    snrDb,
    linearAttenuationAlpha,
  };
}

function generateGaussianSamples(length: number, seed: number): Float64Array {
  const rng = createSeededRng(seed);
  const out = new Float64Array(length);
  for (let i = 0; i < length; i += 2) {
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    const mag = Math.sqrt(-2 * Math.log(u1));
    const z0 = mag * Math.cos(2 * Math.PI * u2);
    const z1 = mag * Math.sin(2 * Math.PI * u2);
    out[i] = z0;
    if (i + 1 < length) out[i + 1] = z1;
  }
  return out;
}

function shapeNoiseSpectrum(white: Float64Array, fs: number, type: NoiseType, seed: number): Float64Array {
  const n = white.length;
  if (type === 'white' || type === 'thermal') {
    return white;
  }

  if (type === 'impulse') {
    const rng = createSeededRng(seed + 99);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      // Sparse high-amplitude spikes + faint background floor
      const r = rng();
      if (r > 0.985) {
        out[i] = (rng() > 0.5 ? 1 : -1) * (4.0 + 4.0 * rng());
      } else {
        out[i] = white[i] * 0.12;
      }
    }
    return out;
  }

  const nfft = nextPowerOfTwo(n);
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  for (let i = 0; i < n; i++) re[i] = white[i];

  fftInPlace(re, im);

  for (let k = 1; k < nfft; k++) {
    const binFreq = k <= nfft / 2 ? (k * fs) / nfft : ((nfft - k) * fs) / nfft;
    const fNorm = Math.max(1, binFreq);
    let weight = 1;
    if (type === 'pink') {
      // PSD ~ 1/f => amplitude ~ 1/sqrt(f)
      weight = 1 / Math.sqrt(fNorm / 20);
    } else if (type === 'brown') {
      // PSD ~ 1/f^2 => amplitude ~ 1/f
      weight = 1 / (fNorm / 20);
    } else if (type === 'blue') {
      // PSD ~ f => amplitude ~ sqrt(f)
      weight = Math.sqrt(fNorm / 200);
    }
    re[k] *= weight;
    im[k] *= weight;
  }
  re[0] = 0;
  im[0] = 0;

  ifftInPlace(re, im);
  const out = new Float64Array(n);
  let rms = 0;
  for (let i = 0; i < n; i++) {
    out[i] = re[i];
    rms += re[i] * re[i];
  }
  rms = Math.sqrt(rms / Math.max(1, n)) || 1;
  for (let i = 0; i < n; i++) out[i] /= rms;
  return out;
}

export interface ChannelOutput {
  attenuated: SignalData;
  noise: SignalData;
  received: SignalData;
  linkBudget: LinkBudgetResult;
  effectiveSnrDb: number;
  signalPowerW: number;
  noisePowerW: number;
  idealChannelActive: boolean;
}

export function runChannel(
  txSignal: SignalData,
  params: SimulationParams,
  bandwidthHz: number
): ChannelOutput {
  const n = txSignal.samples.length;
  const rawLinkBudget = computeLinkBudget(params, bandwidthHz);

  // IDEAL CHANNEL MODE: bypass attenuation, multipath, AWGN, and bandwidth limiting completely
  if (params.idealChannelEnabled || params.propagationModel === 'ideal') {
    const exactCopy = new Float64Array(txSignal.samples);
    const zeroNoise = new Float64Array(n);
    let sigPower = 0;
    for (let i = 0; i < n; i++) sigPower += exactCopy[i] * exactCopy[i];
    sigPower /= Math.max(1, n);

    const idealLinkBudget: LinkBudgetResult = {
      ...rawLinkBudget,
      fsplDb: 0,
      cableLossDb: 0,
      totalPathLossDb: 0,
      linearAttenuationAlpha: 1,
      receivedPowerDbm: params.txPowerDbm,
      linkMarginDb: params.txPowerDbm - params.rxSensitivityDbm,
      isFeasible: true,
      snrDb: 100,
    };

    return {
      attenuated: {
        samples: new Float64Array(exactCopy),
        time: txSignal.time,
        fs: txSignal.fs,
        metadata: {
          id: 's_attenuated',
          label: 'Channel Signal (Ideal Bypass)',
          equation: 's_ch(t) = s_TX(t)  [α = 1.000, Loss = 0.0 dB]',
          units: 'V',
          domainHint: txSignal.metadata.domainHint,
          carrierFreqHz: txSignal.metadata.carrierFreqHz,
          bandwidthHz,
        },
      },
      noise: {
        samples: zeroNoise,
        time: txSignal.time,
        fs: txSignal.fs,
        metadata: {
          id: 'n_channel',
          label: 'Channel Noise n(t) (Ideal Zero)',
          equation: 'n(t) = 0  [IDEAL CHANNEL]',
          units: 'V',
          domainHint: 'noise',
        },
      },
      received: {
        samples: exactCopy,
        time: txSignal.time,
        fs: txSignal.fs,
        metadata: {
          id: 'r_received',
          label: 'Received Channel Output r(t) (Ideal)',
          equation: 'r(t) = s_TX(t)  [No Noise / No Loss / Unlimited BW]',
          units: 'V',
          domainHint: txSignal.metadata.domainHint,
          carrierFreqHz: txSignal.metadata.carrierFreqHz,
          bandwidthHz,
        },
      },
      linkBudget: idealLinkBudget,
      effectiveSnrDb: 100,
      signalPowerW: sigPower,
      noisePowerW: 0,
      idealChannelActive: true,
    };
  }

  // Interactive 2D Bird's-Eye / Side-View Wireless Propagation Environment path
  const isWirelessEnvModel =
    params.propagationModel === 'obstructed' ||
    params.propagationModel === 'reflection' ||
    params.propagationModel === 'diffraction' ||
    params.propagationModel === 'combined';

  if (isWirelessEnvModel) {
    const activeCfg = params.wirelessEnv ?? DEFAULT_WIRELESS_ENV_CONFIG;
    const linkOpts = {
      txPowerDbm: params.txPowerDbm,
      txGainDbi: params.txAntennaGainDbi,
      rxGainDbi: params.rxAntennaGainDbi,
      carrierFreqMHz: params.rfCarrierFreqMHz,
    };
    const envResult =
      params.propagationModel === 'obstructed'
        ? solveBirdEyePropagation(
            params.wirelessEnv?.birdEye ??
              WIRELESS_SCENARIOS.find((s) => s.id === 'blocking-obstacle')!.birdEye!,
            linkOpts
          )
        : params.propagationModel === 'reflection'
          ? solveBirdEyePropagation(
              params.wirelessEnv?.birdEye ??
                WIRELESS_SCENARIOS.find((s) => s.id === 'reflective-surface')!.birdEye!,
              linkOpts
            )
          : params.propagationModel === 'diffraction'
            ? solveSideViewPropagation(
                params.wirelessEnv?.sideView ??
                  WIRELESS_SCENARIOS.find((s) => s.id === 'mountain-obstruction')!.sideView!,
                {
                  ...linkOpts,
                  carrierFreqMHz:
                    params.wirelessEnv?.sideView?.carrierFreqMHz ?? params.rfCarrierFreqMHz,
                }
              )
            : evaluateWirelessEnv(activeCfg, linkOpts);

    const propSnrDb = params.useLinkBudgetSnr
      ? Math.max(-10, Math.min(60, rawLinkBudget.snrDb))
      : params.snrDb;

    const dspOut = applyWirelessEnvToSignal(txSignal, envResult, {
      noiseEnabled: params.noiseEnabled,
      targetSnrDb: propSnrDb,
      noiseSeed: params.noiseSeed,
    });

    const receivedSamples = new Float64Array(dspOut.received);
    const chBwLimit = params.channelBandwidthHz;
    if (chBwLimit && chBwLimit > 20 && chBwLimit < txSignal.fs * 0.48) {
      const nfft = nextPowerOfTwo(n);
      const re = new Float64Array(nfft);
      const im = new Float64Array(nfft);
      for (let i = 0; i < n; i++) re[i] = receivedSamples[i];
      fftInPlace(re, im);
      for (let k = 0; k < nfft; k++) {
        const f = k <= nfft / 2 ? (k * txSignal.fs) / nfft : ((nfft - k) * txSignal.fs) / nfft;
        if (f > chBwLimit) {
          re[k] = 0;
          im[k] = 0;
        }
      }
      ifftInPlace(re, im);
      for (let i = 0; i < n; i++) receivedSamples[i] = re[i];
    }

    let sigPower = 0;
    let actualNoisePower = 0;
    for (let i = 0; i < n; i++) {
      sigPower += dspOut.attenuated[i] * dspOut.attenuated[i];
      actualNoisePower += dspOut.noise[i] * dspOut.noise[i];
    }
    sigPower /= Math.max(1, n);
    actualNoisePower /= Math.max(1, n);

    const updatedBudget: LinkBudgetResult = {
      ...rawLinkBudget,
      fsplDb: envResult.fsplDb,
      totalPathLossDb: envResult.totalPathLossDb,
      receivedPowerDbm: envResult.receivedPowerDbm,
      linkMarginDb: envResult.receivedPowerDbm - params.rxSensitivityDbm,
      isFeasible: envResult.receivedPowerDbm >= params.rxSensitivityDbm,
      snrDb: envResult.receivedPowerDbm - rawLinkBudget.thermalNoiseFloorDbm,
      linearAttenuationAlpha: dspOut.displayGain,
    };

    const envLabelMap: Record<string, string> = {
      obstructed: 'Obstructed / Shadowed Channel',
      reflection: 'Specular Reflection Channel',
      diffraction: 'Terrain Diffraction Channel',
      combined: 'Combined Wireless Propagation',
    };
    const modelLabel = envLabelMap[params.propagationModel ?? 'combined'] ?? 'Wireless Propagation';

    return {
      attenuated: {
        samples: dspOut.attenuated,
        time: txSignal.time,
        fs: txSignal.fs,
        metadata: {
          id: 's_attenuated',
          label: `${modelLabel} Signal`,
          equation: envResult.activeModelSummary,
          units: 'V',
          domainHint: 'passband',
          carrierFreqHz: txSignal.metadata.carrierFreqHz,
          bandwidthHz,
        },
      },
      noise: {
        samples: dspOut.noise,
        time: txSignal.time,
        fs: txSignal.fs,
        metadata: {
          id: 'n_channel',
          label: `Channel Noise n(t) (${params.noiseType})`,
          equation: params.noiseEnabled
            ? `n(t) ~ AWGN  [SNR = ${dspOut.effectiveSnrDb.toFixed(1)} dB]`
            : 'n(t) = 0 (Noise Disabled)',
          units: 'V',
          domainHint: 'noise',
        },
      },
      received: {
        samples: receivedSamples,
        time: txSignal.time,
        fs: txSignal.fs,
        metadata: {
          id: 'r_received',
          label: `Received Output r(t) [${modelLabel}]`,
          equation: envResult.activeModelSummary,
          units: 'V',
          domainHint: 'passband',
          carrierFreqHz: txSignal.metadata.carrierFreqHz,
          bandwidthHz,
        },
      },
      linkBudget: updatedBudget,
      effectiveSnrDb: dspOut.effectiveSnrDb,
      signalPowerW: sigPower,
      noisePowerW: actualNoisePower,
      idealChannelActive: false,
    };
  }

  // Unified propagation model path when explicitly selected (keeps legacy behavior untouched when unset)
  if (params.propagationModel && params.propagationModel !== 'awgn') {
    const propSnrDb = params.useLinkBudgetSnr
      ? Math.max(-10, Math.min(60, rawLinkBudget.snrDb))
      : params.snrDb;
    const propOut = applyPropagationModelToSignal(txSignal, params.propagationModel, {
      txPowerDbm: params.txPowerDbm,
      txGainDbi: params.txAntennaGainDbi,
      rxGainDbi: params.rxAntennaGainDbi,
      carrierFreqMHz: params.rfCarrierFreqMHz,
      distanceKm: params.distanceKm,
      atmosphericLossDb: params.atmosphericLossDb,
      noiseEnabled: params.noiseEnabled,
      snrDb: propSnrDb,
      noiseSeed: params.noiseSeed,
      ionospheric: params.ionosphericParams,
      multipath2D: params.multipath2DParams,
      rayleighDopplerHz: params.rayleighDopplerHz,
      ricianKFactorDb: params.ricianKFactorDb,
    });

    const receivedSamples = new Float64Array(propOut.samples);
    const chBwLimit = params.channelBandwidthHz;
    if (chBwLimit && chBwLimit > 20 && chBwLimit < txSignal.fs * 0.48) {
      const nfft = nextPowerOfTwo(n);
      const re = new Float64Array(nfft);
      const im = new Float64Array(nfft);
      for (let i = 0; i < n; i++) re[i] = receivedSamples[i];
      fftInPlace(re, im);
      for (let k = 0; k < nfft; k++) {
        const f = k <= nfft / 2 ? (k * txSignal.fs) / nfft : ((nfft - k) * txSignal.fs) / nfft;
        if (f > chBwLimit) {
          re[k] = 0;
          im[k] = 0;
        }
      }
      ifftInPlace(re, im);
      for (let i = 0; i < n; i++) receivedSamples[i] = re[i];
    }

    let sigPower = 0;
    let actualNoisePower = 0;
    for (let i = 0; i < n; i++) {
      sigPower += propOut.attenuated[i] * propOut.attenuated[i];
      actualNoisePower += propOut.noise[i] * propOut.noise[i];
    }
    sigPower /= Math.max(1, n);
    actualNoisePower /= Math.max(1, n);

    const updatedBudget: LinkBudgetResult = {
      ...rawLinkBudget,
      fsplDb: propOut.ionospheric?.fsplDb ?? (params.propagationModel === 'fspl' ? propOut.totalLossDb : rawLinkBudget.fsplDb),
      totalPathLossDb: propOut.totalLossDb,
      receivedPowerDbm: propOut.receivedPowerDbm,
      linkMarginDb: propOut.receivedPowerDbm - params.rxSensitivityDbm,
      isFeasible: propOut.receivedPowerDbm >= params.rxSensitivityDbm,
      snrDb: propOut.receivedPowerDbm - rawLinkBudget.thermalNoiseFloorDbm,
      linearAttenuationAlpha: propOut.displayGain,
    };

    const labelMap: Record<string, string> = {
      fspl: 'Free-Space Path Loss',
      ionospheric: 'Ionospheric Skywave',
      'multipath-2d': '2D Multipath Reflection',
      rayleigh: 'Rayleigh Fading (NLOS)',
      rician: 'Rician Fading (LOS)',
    };
    const modelLabel = labelMap[params.propagationModel] ?? params.propagationModel;

    return {
      attenuated: {
        samples: propOut.attenuated,
        time: txSignal.time,
        fs: txSignal.fs,
        metadata: {
          id: 's_attenuated',
          label: `${modelLabel} Signal`,
          equation: propOut.summary,
          units: 'V',
          domainHint: 'passband',
          carrierFreqHz: txSignal.metadata.carrierFreqHz,
          bandwidthHz,
        },
      },
      noise: {
        samples: propOut.noise,
        time: txSignal.time,
        fs: txSignal.fs,
        metadata: {
          id: 'n_channel',
          label: `Channel Noise n(t) (${params.noiseType})`,
          equation: params.noiseEnabled
            ? `n(t) ~ AWGN  [SNR = ${propOut.effectiveSnrDb.toFixed(1)} dB]`
            : 'n(t) = 0 (Noise Disabled)',
          units: 'V',
          domainHint: 'noise',
        },
      },
      received: {
        samples: receivedSamples,
        time: txSignal.time,
        fs: txSignal.fs,
        metadata: {
          id: 'r_received',
          label: `Received Output r(t) [${modelLabel}]`,
          equation: propOut.summary,
          units: 'V',
          domainHint: 'passband',
          carrierFreqHz: txSignal.metadata.carrierFreqHz,
          bandwidthHz,
        },
      },
      linkBudget: updatedBudget,
      effectiveSnrDb: propOut.effectiveSnrDb,
      signalPowerW: sigPower,
      noisePowerW: actualNoisePower,
      idealChannelActive: false,
    };
  }

  const linkBudget = rawLinkBudget;
  const alpha = linkBudget.linearAttenuationAlpha;

  const attenuatedSamples = new Float64Array(n);
  const delaySamples = params.multipathEnabled
    ? Math.max(1, Math.round((params.multipathDelayMs / 1000) * txSignal.fs))
    : 0;

  let sigPower = 0;
  for (let i = 0; i < n; i++) {
    let val = alpha * txSignal.samples[i];
    if (params.multipathEnabled && i >= delaySamples) {
      val += alpha * params.multipathGain * txSignal.samples[i - delaySamples];
    }
    attenuatedSamples[i] = val;
    sigPower += val * val;
  }
  sigPower /= Math.max(1, n);

  const effectiveSnrDb = params.useLinkBudgetSnr
    ? Math.max(-10, Math.min(60, linkBudget.snrDb))
    : params.snrDb;

  const unitNoise = shapeNoiseSpectrum(
    generateGaussianSamples(n, params.noiseSeed),
    txSignal.fs,
    params.noiseType,
    params.noiseSeed
  );

  const noiseSamples = new Float64Array(n);
  const receivedSamples = new Float64Array(n);
  let actualNoisePower = 0;

  if (params.noiseEnabled) {
    const snrLinear = Math.pow(10, effectiveSnrDb / 10);
    const targetNoisePower = sigPower / Math.max(snrLinear, 1e-6);
    let unitPower = 0;
    for (let i = 0; i < n; i++) unitPower += unitNoise[i] * unitNoise[i];
    unitPower /= Math.max(1, n);
    const noiseScale = Math.sqrt(targetNoisePower / Math.max(unitPower, 1e-12));

    for (let i = 0; i < n; i++) {
      const nv = unitNoise[i] * noiseScale;
      noiseSamples[i] = nv;
      actualNoisePower += nv * nv;
      receivedSamples[i] = attenuatedSamples[i] + nv;
    }
    actualNoisePower /= Math.max(1, n);
  } else {
    for (let i = 0; i < n; i++) {
      noiseSamples[i] = 0;
      receivedSamples[i] = attenuatedSamples[i];
    }
  }

  // Optional channel bandwidth limitation (brick-wall low-pass shaping)
  const chBwLimit = params.channelBandwidthHz;
  if (chBwLimit && chBwLimit > 20 && chBwLimit < txSignal.fs * 0.48) {
    const nfft = nextPowerOfTwo(n);
    const re = new Float64Array(nfft);
    const im = new Float64Array(nfft);
    for (let i = 0; i < n; i++) re[i] = receivedSamples[i];
    fftInPlace(re, im);
    for (let k = 0; k < nfft; k++) {
      const f = k <= nfft / 2 ? (k * txSignal.fs) / nfft : ((nfft - k) * txSignal.fs) / nfft;
      if (f > chBwLimit) {
        re[k] = 0;
        im[k] = 0;
      }
    }
    ifftInPlace(re, im);
    for (let i = 0; i < n; i++) receivedSamples[i] = re[i];
  }

  return {
    attenuated: {
      samples: attenuatedSamples,
      time: txSignal.time,
      fs: txSignal.fs,
      metadata: {
        id: 's_attenuated',
        label: 'Attenuated Channel Signal α·s(t)',
        equation: `α·s(t)  [α = ${alpha.toFixed(3)}, Loss = ${linkBudget.totalPathLossDb.toFixed(1)} dB]`,
        units: 'V',
        domainHint: 'passband',
        carrierFreqHz: txSignal.metadata.carrierFreqHz,
        bandwidthHz,
      },
    },
    noise: {
      samples: noiseSamples,
      time: txSignal.time,
      fs: txSignal.fs,
      metadata: {
        id: 'n_channel',
        label: `Channel Noise n(t) (${params.noiseType})`,
        equation: params.noiseEnabled
          ? `n(t) ~ ${params.noiseType.toUpperCase()}  [SNR = ${effectiveSnrDb.toFixed(1)} dB]`
          : 'n(t) = 0 (Noise Disabled)',
        units: 'V',
        domainHint: 'noise',
      },
    },
    received: {
      samples: receivedSamples,
      time: txSignal.time,
      fs: txSignal.fs,
      metadata: {
        id: 'r_received',
        label: 'Received Channel Output r(t)',
        equation: `r(t) = ${alpha.toFixed(3)}·s(t) + n(t)`,
        units: 'V',
        domainHint: 'passband',
        carrierFreqHz: txSignal.metadata.carrierFreqHz,
        bandwidthHz,
      },
    },
    linkBudget,
    effectiveSnrDb,
    signalPowerW: sigPower,
    noisePowerW: actualNoisePower,
    idealChannelActive: false,
  };
}
