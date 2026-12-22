/**
 * Complete Digital Conversion & Audio/Video Cascading DSP Pipeline
 * Connects: Original Input -> Numerical Sampling -> Quantization -> Binary PCM Encoding
 *           -> Digital Channel Bit Errors -> PCM Decoding -> Reconstructed Playable Audio / Video Frame
 */

import {
  applyQuantizer,
  applyReconstructionFilter,
  applySampler,
  pcmDecode,
  pcmEncode,
  type PcmEncodedResult,
  type QuantizerMode,
  type QuantizerResult,
  type SamplerMode,
  type SamplerResult,
} from './digital';
import type { SignalData, VideoImpairmentMode } from './types';

export interface ConversionPipelineConfig {
  samplingEnabled: boolean;
  samplingMode: SamplerMode;
  samplingFreqHz: number;
  quantizationEnabled: boolean;
  quantizerBits: number; // 2..8 bits
  quantizerMode: QuantizerMode;
  pcmEncodingEnabled: boolean;
  channelSnrDb: number;
  noiseEnabled: boolean;
  modulationType: string;
  noiseSeed?: number;
  idealChannelEnabled?: boolean;
}

export interface ConversionPipelineResult {
  originalSignal: SignalData;
  sampledSignal: SignalData;
  quantizedSignal: SignalData;
  pcmSignal: SignalData;
  recoveredSignal: SignalData;
  samplerResult: SamplerResult | null;
  quantizerResult: QuantizerResult | null;
  pcmResult: PcmEncodedResult | null;
  recoveredBits: number[];
  bitErrors: number;
  ber: number;
  reconstructionRmse: number;
  reconstructionSnrDb: number;
}

/** Deterministic PRNG for repeatable channel bit flips */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard complementary error function approximation for theoretical BER */
function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t *
                                  (1.48851587 +
                                    t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? ans : 2 - ans;
}

/** Computes realistic theoretical BER for the active digital modulation scheme at SNR (dB). */
export function computeTheoreticalBer(modulationType: string, snrDb: number): number {
  const snrLin = Math.max(1e-4, Math.pow(10, snrDb / 10));
  switch (modulationType) {
    case 'BPSK':
    case 'QPSK':
    case 'PSK':
      return 0.5 * erfcApprox(Math.sqrt(snrLin));
    case 'DPSK':
      return 0.5 * Math.exp(-snrLin);
    case 'FSK':
      return 0.5 * erfcApprox(Math.sqrt(snrLin / 2));
    case 'ASK':
      return 0.5 * erfcApprox(Math.sqrt(snrLin / 4));
    case 'QAM':
      return Math.min(0.5, 0.75 * erfcApprox(Math.sqrt(snrLin / 10)));
    default:
      return 0.5 * erfcApprox(Math.sqrt(snrLin));
  }
}

/**
 * Runs the true numerical Sampling -> Quantization -> PCM Encoding -> Channel BER -> PCM Decoding
 * -> Reconstruction Filter pipeline on any baseband SignalData.
 */
export function runConversionPipeline(
  inputSignal: SignalData,
  config: ConversionPipelineConfig
): ConversionPipelineResult {
  const { samples, time, fs } = inputSignal;
  const N = samples.length;

  let peak = 0;
  for (let i = 0; i < N; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  const bound = Math.max(0.5, peak);

  // Stage 2: Sampling
  let samplerResult: SamplerResult | null = null;
  let sampledSamples = new Float64Array(samples);
  if (config.samplingEnabled) {
    // Map user-entered sampling frequency into the discrete array safely when input is normalized
    const effSampleFs = Math.max(4, Math.min(fs, config.samplingFreqHz));
    samplerResult = applySampler(samples, time, fs, {
      mode: config.samplingMode,
      sampleRateHz: effSampleFs,
      dutyCycle: 0.28,
    });
    sampledSamples = new Float64Array(samplerResult.samples);
  }

  const sampledSignal: SignalData = {
    samples: sampledSamples,
    time,
    fs,
    referenceSamples: samples,
    referenceLabel: 'Original Input m(t)',
    signalDomainType: config.samplingEnabled ? 'sampled' : 'continuous',
    samplingInfo: samplerResult
      ? {
          sampleRateHz: samplerResult.effectiveFs,
          samplePeriodSec: samplerResult.samplePeriodSec,
          nyquistHz: samplerResult.nyquistHz,
          isAliased: samplerResult.isAliased,
          mode: config.samplingMode,
          sampledInstants: samplerResult.sampledInstants,
        }
      : undefined,
    metadata: {
      id: 'pipe_sampled',
      label: config.samplingEnabled
        ? `Sampled Signal (${config.samplingMode}, Fs=${Math.round(samplerResult!.effectiveFs)} Hz)`
        : 'Pass-Through (Sampling Disabled)',
      equation: config.samplingEnabled
        ? `x_s(t) = x(n T_s),\\; T_s = ${(samplerResult!.samplePeriodSec * 1000).toFixed(2)}\\,\\text{ms}`
        : 'x_s(t) = x(t)',
      units: inputSignal.metadata.units,
      domainHint: config.samplingEnabled ? 'digital' : 'baseband',
    },
  };

  // Stage 3: Quantization
  // For sparse impulse/natural/flat-top modes, quantize held sample values rather than zeros
  let heldForQuant: Float64Array = new Float64Array(sampledSamples);
  if (config.samplingEnabled && samplerResult && samplerResult.sampledInstants.length > 0 && config.samplingMode !== 'sample-hold') {
    const inst = samplerResult.sampledInstants;
    let ptr = 0;
    let held = samples[inst[0]] ?? 0;
    for (let i = 0; i < N; i++) {
      if (ptr < inst.length && i >= inst[ptr]) {
        held = samples[inst[ptr]] ?? 0;
        ptr++;
      }
      heldForQuant[i] = held;
    }
  }

  let quantizerResult: QuantizerResult | null = null;
  let quantizedSamples = new Float64Array(heldForQuant);
  if (config.quantizationEnabled) {
    quantizerResult = applyQuantizer(heldForQuant, {
      mode: config.quantizerMode,
      bits: Math.max(2, Math.min(8, Math.round(config.quantizerBits))),
      minAmp: -bound,
      maxAmp: bound,
      mu: 255,
    });
    quantizedSamples = new Float64Array(quantizerResult.quantized);
  }

  const quantizedSignal: SignalData = {
    samples: quantizedSamples,
    time,
    fs,
    referenceSamples: samples,
    referenceLabel: 'Original Input m(t)',
    signalDomainType: config.quantizationEnabled ? 'quantized' : sampledSignal.signalDomainType,
    quantizationInfo: quantizerResult
      ? {
          bits: config.quantizerBits,
          levels: quantizerResult.levels,
          stepSize: quantizerResult.stepSize,
          sqnrDb: quantizerResult.sqnrDb,
          theoreticalSqnrDb: quantizerResult.theoreticalSqnrDb,
          noisePower: quantizerResult.quantizationNoisePower,
          mode: config.quantizerMode,
          errorSamples: quantizerResult.error,
        }
      : undefined,
    metadata: {
      id: 'pipe_quantized',
      label: config.quantizationEnabled
        ? `Quantized Signal (${config.quantizerBits}-bit, L=${quantizerResult!.levels})`
        : 'Pass-Through (Quantization Disabled)',
      equation: config.quantizationEnabled
        ? `x_q[n] = Q_{${quantizerResult!.levels}}(x_s[n]),\\; \\Delta=${quantizerResult!.stepSize.toFixed(3)}\\,\\text{V}`
        : 'x_q(t) = x_s(t)',
      units: inputSignal.metadata.units,
      domainHint: config.quantizationEnabled ? 'digital' : 'baseband',
    },
  };

  // Stage 4: Binary PCM Encoding
  let pcmResult: PcmEncodedResult | null = null;
  let recoveredBits: number[] = [];
  let bitErrors = 0;
  let ber = 0;
  let reconstructedSamples = new Float64Array(quantizedSamples);

  if (config.pcmEncodingEnabled && quantizerResult) {
    // Cap decimation step so waveform preview stays snappy while genuinely encoding real quantized samples
    const decimateStep = Math.max(1, Math.floor(quantizerResult.indices.length / 40));
    const encoded = pcmEncode(
      quantizerResult.indices,
      config.quantizerBits,
      N,
      fs,
      decimateStep
    );
    pcmResult = encoded;

    // Stage 5: Apply deterministic channel bit errors matching theoretical BER (bypassed in Ideal Channel mode)
    const pErr =
      config.idealChannelEnabled || !config.noiseEnabled
        ? 0
        : computeTheoreticalBer(config.modulationType, config.channelSnrDb);
    const rng = createRng((config.noiseSeed ?? 1337) + 4242);
    recoveredBits = encoded.bits.map((b) => {
      if (rng() < pErr) {
        bitErrors++;
        return b === 1 ? 0 : 1;
      }
      return b;
    });
    ber = encoded.bits.length > 0 ? bitErrors / encoded.bits.length : 0;

    // Decode received PCM bits back into continuous amplitude steps
    reconstructedSamples = new Float64Array(
      pcmDecode(recoveredBits, config.quantizerBits, -bound, bound, N)
    );
  } else if (config.samplingEnabled && samplerResult) {
    // Analog sampled reconstruction via windowed sinc filter
    reconstructedSamples = new Float64Array(
      applyReconstructionFilter(
        quantizedSamples,
        fs,
        Math.max(10, Math.min(fs * 0.42, samplerResult.effectiveFs * 0.48)),
        false
      )
    );
  }

  // Smooth final reconstructed waveform slightly for anti-image output
  const smoothOut = config.pcmEncodingEnabled
    ? applyReconstructionFilter(reconstructedSamples, fs, Math.max(20, fs * 0.14), false)
    : reconstructedSamples;

  let mse = 0;
  let sigPow = 0;
  for (let i = 0; i < N; i++) {
    const diff = smoothOut[i] - samples[i];
    mse += diff * diff;
    sigPow += samples[i] * samples[i];
  }
  mse /= Math.max(1, N);
  sigPow /= Math.max(1, N);
  const reconstructionRmse = Math.sqrt(mse);
  const reconstructionSnrDb = Math.max(-10, Math.min(60, 10 * Math.log10(Math.max(sigPow, 1e-12) / Math.max(mse, 1e-12))));

  const pcmSignal: SignalData = {
    samples: pcmResult ? pcmResult.waveform : new Float64Array(N),
    time,
    fs,
    binaryBits: pcmResult?.bits ?? [],
    recoveredBits,
    ber,
    bitRateBps: pcmResult?.bitRateBps,
    signalDomainType: 'binary',
    metadata: {
      id: 'pipe_pcm',
      label: pcmResult
        ? `PCM Binary Stream (${pcmResult.bits.length} bits · ${Math.round(pcmResult.bitRateBps)} bps)`
        : 'PCM Encoding Disabled',
      equation: pcmResult
        ? `R_b = n \\cdot F_s = ${config.quantizerBits} \\times ${Math.round(samplerResult?.effectiveFs ?? config.samplingFreqHz)}`
        : 'PCM bypassed',
      units: 'logic',
      domainHint: 'digital',
    },
  };

  const recoveredSignal: SignalData = {
    samples: smoothOut,
    time,
    fs,
    referenceSamples: samples,
    referenceLabel: 'Original Input m(t)',
    ber,
    recoveredBits,
    signalDomainType: 'continuous',
    metadata: {
      id: 'pipe_reconstructed',
      label: 'Reconstructed Output (Post-Decoder & LPF)',
      equation: `\\hat{x}(t) \\; (\\text{RMSE}=${reconstructionRmse.toFixed(3)},\\; \\text{SNR}=${reconstructionSnrDb.toFixed(1)}\\,\\text{dB})`,
      units: inputSignal.metadata.units,
      domainHint: 'baseband',
    },
  };

  return {
    originalSignal: inputSignal,
    sampledSignal,
    quantizedSignal,
    pcmSignal,
    recoveredSignal,
    samplerResult,
    quantizerResult,
    pcmResult,
    recoveredBits,
    bitErrors,
    ber,
    reconstructionRmse,
    reconstructionSnrDb,
  };
}

/**
 * Produces a genuinely processed & quantized Float32Array audio buffer representing
 * the real uploaded audio after Sampling (decimation/hold), Quantization (n-bit levels),
 * and Channel Bit-Error / AWGN simulation so the user can actually listen to the received audio.
 */
export function processAudioThroughLink(
  rawAudio: Float32Array,
  nativeSampleRate: number,
  config: {
    targetSampleRateHz: number;
    quantizerBits: number;
    quantizationEnabled: boolean;
    samplingEnabled: boolean;
    snrDb: number;
    noiseEnabled: boolean;
    modulationType: string;
    seed?: number;
    idealChannelEnabled?: boolean;
  }
): Float32Array {
  const N = rawAudio.length;
  const out = new Float32Array(N);
  // Ideal channel returns an exact copy of the original audio
  if (config.idealChannelEnabled) {
    out.set(rawAudio);
    return out;
  }
  const holdStep = config.samplingEnabled
    ? Math.max(1, Math.round(nativeSampleRate / Math.max(500, Math.min(nativeSampleRate, config.targetSampleRateHz))))
    : 1;
  const levels = config.quantizationEnabled ? Math.pow(2, Math.max(2, Math.min(16, Math.round(config.quantizerBits)))) : 0;
  const snrLin = Math.max(0.1, Math.pow(10, config.snrDb / 10));
  const noiseSigma =
    config.idealChannelEnabled || !config.noiseEnabled
      ? 0
      : Math.min(0.45, 0.45 / Math.sqrt(snrLin));
  const rng = createRng(config.seed ?? 9001);

  let held = 0;
  for (let i = 0; i < N; i++) {
    if (i % holdStep === 0) {
      let s = rawAudio[i];
      if (levels > 0) {
        const clamped = Math.max(-1, Math.min(1, s));
        const q = Math.round(((clamped + 1) / 2) * (levels - 1));
        s = (q / (levels - 1)) * 2 - 1;
      }
      held = s;
    }
    const nVal =
      noiseSigma > 0
        ? (rng() + rng() + rng() - 1.5) * 1.15 * noiseSigma
        : 0;
    out[i] = Math.max(-1, Math.min(1, held + nVal));
  }
  return out;
}

/**
 * Applies documented channel impairment models to an aspect-ratio-preserving luminance video frame.
 * All corruption scales strictly from channel SNR, noiseEnabled, quantizerBits, and idealChannelEnabled.
 */
export function simulateVideoFrameTransmission(
  lumaPixels: Float64Array,
  snrDb: number,
  noiseEnabled: boolean,
  quantizerBits: number,
  seed = 77,
  options?: {
    idealChannelEnabled?: boolean;
    impairmentMode?: VideoImpairmentMode;
    width?: number;
    height?: number;
  }
): {
  received: Float64Array;
  psnrDb: number;
  mse: number;
  mode: VideoImpairmentMode | 'ideal';
  bitErrors: number;
  packetLossPct: number;
} {
  const N = lumaPixels.length;
  const received = new Float64Array(N);

  if (options?.idealChannelEnabled) {
    received.set(lumaPixels);
    return {
      received,
      psnrDb: 99,
      mse: 0,
      mode: 'ideal',
      bitErrors: 0,
      packetLossPct: 0,
    };
  }

  const mode: VideoImpairmentMode = options?.impairmentMode ?? 'pixel-noise';
  const width = options?.width ?? Math.max(1, Math.round(Math.sqrt(N)));
  const height = options?.height ?? Math.max(1, Math.floor(N / width));
  const levels = Math.pow(2, Math.max(2, Math.min(8, Math.round(quantizerBits))));
  const snrLin = Math.max(0.15, Math.pow(10, snrDb / 10));
  const sigma = noiseEnabled ? Math.min(0.42, 0.5 / Math.sqrt(snrLin)) : 0;
  const rng = createRng(seed);

  let bitErrors = 0;
  let droppedPixels = 0;

  if (mode === 'pixel-noise') {
    for (let i = 0; i < N; i++) {
      const q = Math.round(Math.max(0, Math.min(1, lumaPixels[i])) * (levels - 1)) / (levels - 1);
      const noise = sigma > 0 ? (rng() + rng() + rng() - 1.5) * 1.15 * sigma : 0;
      received[i] = Math.max(0, Math.min(1, q + noise));
    }
  } else if (mode === 'bit-errors') {
    const pBit = noiseEnabled ? Math.min(0.18, computeTheoreticalBer('BPSK', snrDb)) : 0;
    const maxByte = 255;
    for (let i = 0; i < N; i++) {
      const q = Math.round(Math.max(0, Math.min(1, lumaPixels[i])) * (levels - 1)) / (levels - 1);
      let byte = Math.max(0, Math.min(maxByte, Math.round(q * maxByte)));
      if (pBit > 0) {
        for (let b = 0; b < 8; b++) {
          if (rng() < pBit) {
            byte ^= 1 << b;
            bitErrors++;
          }
        }
      }
      received[i] = byte / maxByte;
    }
  } else if (mode === 'packet-loss') {
    const dropProb = noiseEnabled
      ? Math.max(0, Math.min(0.45, 0.38 * Math.exp(-Math.max(-2, snrDb) / 9)))
      : 0;
    const blockSize = Math.max(4, Math.min(16, Math.round(Math.min(width, height) / 16)));
    for (let by = 0; by < height; by += blockSize) {
      for (let bx = 0; bx < width; bx += blockSize) {
        const lost = dropProb > 0 && rng() < dropProb;
        for (let dy = 0; dy < blockSize && by + dy < height; dy++) {
          for (let dx = 0; dx < blockSize && bx + dx < width; dx++) {
            const idx = (by + dy) * width + (bx + dx);
            if (idx >= N) continue;
            if (lost) {
              // Conceal dropped macroblock by repeating prior row if available, else dark gray
              const fallbackIdx = by > 0 ? (by - 1) * width + (bx + dx) : -1;
              received[idx] = fallbackIdx >= 0 && fallbackIdx < N ? received[fallbackIdx] * 0.45 : 0.08;
              droppedPixels++;
            } else {
              const q = Math.round(Math.max(0, Math.min(1, lumaPixels[idx])) * (levels - 1)) / (levels - 1);
              received[idx] = q;
            }
          }
        }
      }
    }
  } else {
    // frame-degradation: horizontal band attenuation + subtle SNR-driven smoothing + additive noise
    const tearProb = noiseEnabled ? Math.max(0, Math.min(0.3, 0.22 * Math.exp(-Math.max(-2, snrDb) / 10))) : 0;
    for (let y = 0; y < height; y++) {
      const rowShift = tearProb > 0 && rng() < tearProb ? Math.round((rng() - 0.5) * width * 0.08) : 0;
      for (let x = 0; x < width; x++) {
        const srcX = Math.max(0, Math.min(width - 1, x - rowShift));
        const idx = y * width + x;
        const srcIdx = y * width + srcX;
        const leftIdx = y * width + Math.max(0, srcX - 1);
        const rightIdx = y * width + Math.min(width - 1, srcX + 1);
        const blur = 0.5 * lumaPixels[srcIdx] + 0.25 * lumaPixels[leftIdx] + 0.25 * lumaPixels[rightIdx];
        const q = Math.round(Math.max(0, Math.min(1, blur)) * (levels - 1)) / (levels - 1);
        const nVal = sigma > 0 ? (rng() + rng() + rng() - 1.5) * 0.65 * sigma : 0;
        received[idx] = Math.max(0, Math.min(1, q + nVal));
      }
    }
  }

  let mse = 0;
  for (let i = 0; i < N; i++) {
    const err = received[i] - lumaPixels[i];
    mse += err * err;
  }
  mse /= Math.max(1, N);
  const psnrDb = mse > 1e-10 ? Math.min(60, 10 * Math.log10(1 / mse)) : 60;
  return {
    received,
    psnrDb,
    mse,
    mode,
    bitErrors,
    packetLossPct: N > 0 ? (droppedPixels / N) * 100 : 0,
  };
}
