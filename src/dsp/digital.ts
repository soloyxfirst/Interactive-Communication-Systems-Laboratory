/**
 * Digital Communication & Sampling DSP Engine
 * Pure deterministic TypeScript functions for:
 *  - Sampling (Ideal, Natural, Flat-Top, Sample-and-Hold, Reconstruction Filter)
 *  - Quantization (Uniform, Non-Uniform mu-law, Mid-Rise, Mid-Tread)
 *  - PCM Encoding / Decoding & 7 Line Coding schemes
 *  - Digital Modulation & Demodulation matching the reference PDF:
 *    ASK, FSK, BPSK, DPSK, QPSK, QAM (4/16/64)
 */

import type { SignalData } from './types';

export type SignalDomainType =
  | 'continuous'
  | 'sampled'
  | 'quantized'
  | 'binary'
  | 'digital-waveform'
  | 'passband'
  | 'complex';

export type SamplerMode = 'ideal' | 'natural' | 'flat-top' | 'sample-hold';
export type QuantizerMode = 'uniform' | 'non-uniform' | 'mid-rise' | 'mid-tread';
export type LineCodeScheme =
  | 'NRZ-L'
  | 'NRZ-I'
  | 'Unipolar NRZ'
  | 'Polar NRZ'
  | 'RZ'
  | 'Manchester'
  | 'Differential Manchester';

export type DigitalModScheme = 'ASK' | 'FSK' | 'BPSK' | 'DPSK' | 'QPSK' | 'QAM';

export interface SamplerParams {
  mode: SamplerMode;
  sampleRateHz: number; // Fs
  dutyCycle?: number; // for natural / flat-top pulse width fraction (0.05..0.95)
  phaseDeg?: number;
  startTimeSec?: number;
  durationSec?: number;
}

export interface SamplerResult {
  samples: Float64Array;
  sampledInstants: number[]; // indices where sampling pulses occurred
  sampledValues: number[];
  nyquistHz: number;
  isAliased: boolean;
  effectiveFs: number;
  samplePeriodSec: number;
}

export interface QuantizerParams {
  mode: QuantizerMode;
  bits: number; // n -> L = 2^n
  minAmp: number;
  maxAmp: number;
  mu?: number; // mu-law compression parameter (default 255)
}

export interface QuantizerResult {
  quantized: Float64Array;
  error: Float64Array;
  indices: Int32Array;
  levels: number; // L = 2^n
  stepSize: number; // Delta
  quantizationNoisePower: number;
  sqnrDb: number;
  theoreticalSqnrDb: number;
  decisionLevels: number[];
}

export interface PcmEncodedResult {
  bits: number[];
  bitString: string;
  bitsPerSample: number;
  sampleIndices: number[];
  bitRateBps: number;
  waveform: Float64Array; // unipolar 0/1 NRZ bit stream aligned to input time axis
}

export interface LineCodeResult {
  scheme: LineCodeScheme;
  waveform: Float64Array;
  bits: number[];
  transitionsPerBit: number;
  dcComponent: number;
}

export interface DigitalModResult {
  scheme: DigitalModScheme;
  bits: number[];
  carrier: Float64Array;
  modulated: Float64Array;
  received: Float64Array;
  demodulated: Float64Array;
  recoveredBits: number[];
  recoveredWaveform: Float64Array;
  intermediates: Record<string, Float64Array>;
  constellation: Array<{ i: number; q: number; idealI: number; idealQ: number; symbol: string }>;
  eyeTraces: Float64Array[]; // each trace spans 2 symbol periods
  bitErrors: number;
  ber: number;
  symbolErrors: number;
  ser: number;
  symbolsCount: number;
  order: number;
  bitRateBps: number;
  symbolRateBaud: number;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianRandom(rand: () => number): number {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Parses a binary string (e.g. "101010110") cleanly, defaulting invalid inputs. */
export function parseBitSequence(raw: string | undefined, fallback = '101101001010'): number[] {
  const cleaned = (raw ?? '').replace(/[^01]/g, '');
  const src = cleaned.length >= 2 ? cleaned : fallback;
  return src.split('').map((c) => (c === '1' ? 1 : 0));
}

export function bitsToString(bits: number[], maxLen = 64): string {
  if (bits.length <= maxLen) return bits.join('');
  return `${bits.slice(0, maxLen).join('')}...`;
}

/**
 * Estimates the maximum significant frequency (Hz) of a real signal via zero-crossings
 * and autocorrelation-free spectral energy check (fast, pure, no external deps).
 */
export function estimateDominantFrequency(samples: Float64Array, fs: number): number {
  if (samples.length < 4 || fs <= 0) return 0;
  let mean = 0;
  for (let i = 0; i < samples.length; i++) mean += samples[i];
  mean /= samples.length;
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1] - mean;
    const curr = samples[i] - mean;
    if ((prev <= 0 && curr > 0) || (prev >= 0 && curr < 0)) crossings++;
  }
  const duration = samples.length / fs;
  return duration > 0 ? crossings / (2 * duration) : 0;
}

/**
 * Performs ideal impulse, natural pulse, flat-top PAM, or sample-and-hold sampling.
 */
export function applySampler(
  input: Float64Array,
  time: Float64Array,
  simFs: number,
  params: SamplerParams
): SamplerResult {
  const N = input.length;
  const out = new Float64Array(N);
  const sampleFs = Math.max(1, Math.min(simFs, params.sampleRateHz));
  const ts = 1 / sampleFs;
  const duty = Math.max(0.05, Math.min(0.95, params.dutyCycle ?? 0.25));
  const pulseSamples = Math.max(1, Math.round((duty * simFs) / sampleFs));
  const phaseOffsetSec = ((params.phaseDeg ?? 0) / 360) * ts;
  const startTime = Math.max(0, params.startTimeSec ?? 0);
  const endTime = params.durationSec && params.durationSec > 0
    ? startTime + params.durationSec
    : (N - 1) / simFs;

  const sampledInstants: number[] = [];
  const sampledValues: number[] = [];

  const stepSamples = Math.max(1, Math.round(simFs / sampleFs));
  const startIdx = Math.max(0, Math.round((startTime + phaseOffsetSec) * simFs));

  let heldValue = 0;
  let nextSampleIdx = startIdx;

  for (let i = 0; i < N; i++) {
    const t = time[i] ?? i / simFs;
    if (t < startTime || t > endTime) {
      out[i] = 0;
      continue;
    }

    if (i >= nextSampleIdx) {
      heldValue = input[i];
      sampledInstants.push(i);
      sampledValues.push(heldValue);
      nextSampleIdx += stepSamples;
    }

    const offsetInPeriod = i - (sampledInstants.length > 0 ? sampledInstants[sampledInstants.length - 1] : i);
    if (params.mode === 'ideal') {
      out[i] = offsetInPeriod === 0 ? heldValue : 0;
    } else if (params.mode === 'natural') {
      out[i] = offsetInPeriod >= 0 && offsetInPeriod < pulseSamples ? input[i] : 0;
    } else if (params.mode === 'flat-top') {
      out[i] = offsetInPeriod >= 0 && offsetInPeriod < pulseSamples ? heldValue : 0;
    } else {
      // sample-hold
      out[i] = heldValue;
    }
  }

  const domFreq = estimateDominantFrequency(input, simFs);
  const nyquistHz = 2 * domFreq;
  const isAliased = domFreq > 0 && sampleFs <= nyquistHz;

  return {
    samples: out,
    sampledInstants,
    sampledValues,
    nyquistHz,
    isAliased,
    effectiveFs: sampleFs,
    samplePeriodSec: ts,
  };
}

/**
 * Reconstructs a continuous-time signal from sampled values using windowed sinc interpolation
 * (Whitaker-Shannon reconstruction filter) or smooth low-pass zero-phase filtering.
 */
export function applyReconstructionFilter(
  input: Float64Array,
  fs: number,
  cutoffHz: number,
  gainCompensation = true
): Float64Array {
  const N = input.length;
  const out = new Float64Array(N);
  const fc = Math.max(1, Math.min(fs * 0.48, cutoffHz));
  const normFc = fc / fs;
  const halfOrder = Math.min(48, Math.floor(N / 8));
  const coeffs = new Float64Array(2 * halfOrder + 1);
  let sum = 0;

  for (let k = -halfOrder; k <= halfOrder; k++) {
    const sincVal = k === 0 ? 2 * normFc : Math.sin(2 * Math.PI * normFc * k) / (Math.PI * k);
    const windowVal = 0.54 - 0.46 * Math.cos((2 * Math.PI * (k + halfOrder)) / (2 * halfOrder));
    const h = sincVal * windowVal;
    coeffs[k + halfOrder] = h;
    sum += h;
  }

  // Detect pulse sparsity to boost gain on impulse/natural/flat-top sampled inputs
  let nonZeroCount = 0;
  for (let i = 0; i < N; i++) if (Math.abs(input[i]) > 1e-6) nonZeroCount++;
  const dutyEst = Math.max(0.05, nonZeroCount / Math.max(1, N));
  const gain = gainCompensation && dutyEst < 0.7 ? 1 / Math.max(0.08, dutyEst * sum) : 1 / Math.max(1e-6, sum);

  for (let i = 0; i < N; i++) {
    let acc = 0;
    for (let k = -halfOrder; k <= halfOrder; k++) {
      const idx = i + k;
      if (idx >= 0 && idx < N) acc += input[idx] * coeffs[k + halfOrder];
    }
    out[i] = acc * gain;
  }
  return out;
}

/**
 * Quantizes an input signal using Uniform, Non-Uniform (mu-law), Mid-Rise, or Mid-Tread quantization.
 */
export function applyQuantizer(input: Float64Array, params: QuantizerParams): QuantizerResult {
  const N = input.length;
  const bits = Math.max(1, Math.min(12, Math.round(params.bits)));
  const levels = 1 << bits; // L = 2^n
  const minAmp = Math.min(params.minAmp, params.maxAmp - 1e-3);
  const maxAmp = Math.max(params.maxAmp, minAmp + 1e-3);
  const span = maxAmp - minAmp;
  const stepSize = span / levels;
  const mu = Math.max(1, params.mu ?? 255);

  const quantized = new Float64Array(N);
  const error = new Float64Array(N);
  const indices = new Int32Array(N);

  const decisionLevels: number[] = [];
  for (let k = 0; k <= levels; k++) {
    decisionLevels.push(minAmp + k * stepSize);
  }

  let sigPowerSum = 0;
  let errPowerSum = 0;

  for (let i = 0; i < N; i++) {
    const x = Math.max(minAmp, Math.min(maxAmp, input[i]));
    let qVal = 0;
    let qIdx = 0;

    if (params.mode === 'non-uniform') {
      // Normalize to [-1, 1] relative to [minAmp, maxAmp]
      const xNorm = ((x - minAmp) / span) * 2 - 1;
      const companded = Math.sign(xNorm) * (Math.log(1 + mu * Math.abs(xNorm)) / Math.log(1 + mu));
      const idx = Math.max(0, Math.min(levels - 1, Math.floor(((companded + 1) / 2) * levels)));
      const qComp = ((idx + 0.5) / levels) * 2 - 1;
      const expanded = Math.sign(qComp) * ((Math.pow(1 + mu, Math.abs(qComp)) - 1) / mu);
      qVal = minAmp + ((expanded + 1) / 2) * span;
      qIdx = idx;
    } else if (params.mode === 'mid-tread') {
      // Reconstructs zero exactly (output level at 0)
      const centered = Math.round(x / stepSize);
      const minIdx = Math.round(minAmp / stepSize);
      const maxIdx = minIdx + levels - 1;
      const clampedLevel = Math.max(minIdx, Math.min(maxIdx, centered));
      qVal = clampedLevel * stepSize;
      qIdx = clampedLevel - minIdx;
    } else {
      // 'uniform' and 'mid-rise' reconstruct midpoints (no level at exact center 0)
      const rawIdx = Math.floor((x - minAmp) / stepSize);
      qIdx = Math.max(0, Math.min(levels - 1, rawIdx));
      qVal = minAmp + (qIdx + 0.5) * stepSize;
    }

    quantized[i] = qVal;
    indices[i] = qIdx;
    const e = input[i] - qVal;
    error[i] = e;
    sigPowerSum += input[i] * input[i];
    errPowerSum += e * e;
  }

  const sigPower = sigPowerSum / Math.max(1, N);
  const quantizationNoisePower = errPowerSum / Math.max(1, N);
  const sqnrDb =
    quantizationNoisePower > 1e-12
      ? 10 * Math.log10(Math.max(1e-12, sigPower) / quantizationNoisePower)
      : 96;
  const theoreticalSqnrDb = 6.02 * bits + 1.76;

  return {
    quantized,
    error,
    indices,
    levels,
    stepSize,
    quantizationNoisePower,
    sqnrDb,
    theoreticalSqnrDb,
    decisionLevels,
  };
}

/** Encodes quantized sample indices to a binary PCM bit stream and aligned NRZ waveform. */
export function pcmEncode(
  indices: Int32Array,
  bitsPerSample: number,
  targetLength: number,
  fs: number,
  decimateStep?: number
): PcmEncodedResult {
  const nBits = Math.max(1, Math.min(12, Math.round(bitsPerSample)));
  const maxVal = (1 << nBits) - 1;
  const step = Math.max(1, decimateStep ?? Math.max(1, Math.floor(indices.length / 24)));
  const bits: number[] = [];
  const sampleIndices: number[] = [];

  for (let i = 0; i < indices.length; i += step) {
    const clamped = Math.max(0, Math.min(maxVal, indices[i]));
    sampleIndices.push(i);
    for (let b = nBits - 1; b >= 0; b--) {
      bits.push((clamped >> b) & 1);
    }
  }

  const waveform = new Float64Array(targetLength);
  if (bits.length > 0) {
    for (let i = 0; i < targetLength; i++) {
      const bitIdx = Math.min(bits.length - 1, Math.floor((i / targetLength) * bits.length));
      waveform[i] = bits[bitIdx];
    }
  }

  const durationSec = targetLength / Math.max(1, fs);
  const bitRateBps = durationSec > 0 ? bits.length / durationSec : 0;

  return {
    bits,
    bitString: bitsToString(bits, 96),
    bitsPerSample: nBits,
    sampleIndices,
    bitRateBps,
    waveform,
  };
}

/** Decodes a binary PCM bit stream back into a stepped quantized analog waveform. */
export function pcmDecode(
  bits: number[],
  bitsPerSample: number,
  minAmp: number,
  maxAmp: number,
  targetLength: number
): Float64Array {
  const nBits = Math.max(1, Math.min(12, Math.round(bitsPerSample)));
  const levels = 1 << nBits;
  const stepSize = (maxAmp - minAmp) / levels;
  const numSamples = Math.floor(bits.length / nBits);
  const decodedValues: number[] = [];

  for (let s = 0; s < numSamples; s++) {
    let idx = 0;
    for (let b = 0; b < nBits; b++) {
      idx = (idx << 1) | (bits[s * nBits + b] ? 1 : 0);
    }
    decodedValues.push(minAmp + (idx + 0.5) * stepSize);
  }

  const out = new Float64Array(targetLength);
  if (decodedValues.length === 0) return out;

  for (let i = 0; i < targetLength; i++) {
    const pos = Math.min(decodedValues.length - 1, Math.floor((i / targetLength) * decodedValues.length));
    out[i] = decodedValues[pos];
  }
  return out;
}

/** Encodes a binary bit array into one of the 7 standard digital line-coding waveforms. */
export function lineEncode(
  bits: number[],
  scheme: LineCodeScheme,
  targetLength: number,
  amplitude = 1
): LineCodeResult {
  const safeBits = bits.length > 0 ? bits : [1, 0, 1, 1, 0, 0, 1, 0];
  const out = new Float64Array(targetLength);
  const samplesPerBit = targetLength / safeBits.length;

  let lastLevel = amplitude; // for NRZ-I / Diff Manchester
  let diffState = amplitude;
  let transitions = 0;
  let dcSum = 0;
  let prevSample = 0;

  for (let b = 0; b < safeBits.length; b++) {
    const bit = safeBits[b] ? 1 : 0;
    const iStart = Math.floor(b * samplesPerBit);
    const iEnd = Math.min(targetLength, Math.floor((b + 1) * samplesPerBit));
    const iMid = iStart + Math.floor((iEnd - iStart) / 2);

    if (scheme === 'NRZ-I' && bit === 1) {
      lastLevel = -lastLevel;
    }

    if (scheme === 'Differential Manchester') {
      if (bit === 0) diffState = -diffState;
    }

    for (let i = iStart; i < iEnd; i++) {
      let val = 0;
      switch (scheme) {
        case 'Unipolar NRZ':
          val = bit === 1 ? amplitude : 0;
          break;
        case 'Polar NRZ':
        case 'NRZ-L':
          val = bit === 1 ? amplitude : -amplitude;
          break;
        case 'NRZ-I':
          val = lastLevel;
          break;
        case 'RZ':
          val = i < iMid ? (bit === 1 ? amplitude : -amplitude) : 0;
          break;
        case 'Manchester':
          // IEEE 802.3: 1 -> low-to-high, 0 -> high-to-low
          val = bit === 1 ? (i < iMid ? -amplitude : amplitude) : i < iMid ? amplitude : -amplitude;
          break;
        case 'Differential Manchester':
          // Transition always in the middle; transition at start if bit === 0
          val = i < iMid ? diffState : -diffState;
          break;
      }
      out[i] = val;
      dcSum += val;
      if (i > 0 && Math.sign(val) !== Math.sign(prevSample)) transitions++;
      prevSample = val;
    }
    if (scheme === 'Differential Manchester') {
      diffState = -diffState;
    }
  }

  return {
    scheme,
    waveform: out,
    bits: safeBits,
    transitionsPerBit: transitions / safeBits.length,
    dcComponent: dcSum / Math.max(1, targetLength),
  };
}

/** Decodes a line-coded waveform back to binary bits using matched sampling inside each bit slot. */
export function lineDecode(
  waveform: Float64Array,
  scheme: LineCodeScheme,
  numBits: number
): number[] {
  const n = Math.max(1, numBits);
  const spb = waveform.length / n;
  const bits: number[] = [];
  let prevLevel = 1;
  let prevEndLevel = 1;

  for (let b = 0; b < n; b++) {
    const iStart = Math.floor(b * spb);
    const iEnd = Math.min(waveform.length, Math.floor((b + 1) * spb));
    const len = Math.max(1, iEnd - iStart);
    const firstIdx = iStart + Math.floor(len * 0.25);
    const midIdx = iStart + Math.floor(len * 0.5);
    const secondIdx = Math.min(waveform.length - 1, iStart + Math.floor(len * 0.75));
    const sFirst = waveform[firstIdx] ?? 0;
    const sSecond = waveform[secondIdx] ?? 0;

    switch (scheme) {
      case 'Unipolar NRZ':
        bits.push((waveform[midIdx] ?? 0) > 0.25 ? 1 : 0);
        break;
      case 'Polar NRZ':
      case 'NRZ-L':
        bits.push((waveform[midIdx] ?? 0) >= 0 ? 1 : 0);
        break;
      case 'NRZ-I': {
        const cur = (waveform[midIdx] ?? 0) >= 0 ? 1 : -1;
        bits.push(cur !== prevLevel ? 1 : 0);
        prevLevel = cur;
        break;
      }
      case 'RZ':
        bits.push(sFirst >= 0 ? 1 : 0);
        break;
      case 'Manchester':
        bits.push(sSecond > sFirst ? 1 : 0);
        break;
      case 'Differential Manchester': {
        const startSign = sFirst >= 0 ? 1 : -1;
        const endSign = sSecond >= 0 ? 1 : -1;
        bits.push(startSign !== prevEndLevel ? 0 : 1);
        prevEndLevel = endSign;
        break;
      }
    }
  }
  return bits;
}

function getQamLevels(order: number): number[] {
  if (order >= 64) return [-7, -5, -3, -1, 1, 3, 5, 7];
  if (order >= 16) return [-3, -1, 1, 3];
  return [-1, 1];
}

function nearestLevel(v: number, levels: number[]): { level: number; idx: number } {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < levels.length; i++) {
    const d = Math.abs(v - levels[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return { level: levels[bestIdx], idx: bestIdx };
}

function grayEncode(n: number): number {
  return n ^ (n >> 1);
}

function grayDecode(g: number): number {
  let n = g;
  for (let shift = 1; shift < 8; shift <<= 1) n ^= n >> shift;
  return n;
}

export interface DigitalModOptions {
  scheme: DigitalModScheme;
  bits: number[];
  fs: number;
  sampleCount: number;
  carrierAmplitude: number;
  carrierFrequency: number;
  carrierPhaseDeg?: number;
  fskMarkFreq?: number; // ω_c1
  fskSpaceFreq?: number; // ω_c0
  qamOrder?: 4 | 16 | 64;
  coherent?: boolean;
  snrDb?: number;
  noiseEnabled?: boolean;
  noiseSeed?: number;
}

export interface DigitalModulatorParams {
  scheme: DigitalModScheme;
  bits: number[];
  fs: number;
  sampleCount: number;
  carrierAmplitude: number;
  carrierFrequency: number;
  carrierPhaseDeg?: number;
  fskMarkFreq?: number;
  fskSpaceFreq?: number;
  qamOrder?: 4 | 16 | 64;
}

export interface DigitalModulatorResult {
  scheme: DigitalModScheme;
  bits: number[];
  carrier: Float64Array;
  carrierQ: Float64Array;
  modulated: Float64Array;
  intermediates: Record<string, Float64Array>;
  idealSymbols: Array<{ i: number; q: number; symbol: string; bits: number[] }>;
  symbolsCount: number;
  order: number;
  bitRateBps: number;
  symbolRateBaud: number;
}

export interface DigitalDemodulatorParams {
  scheme: DigitalModScheme;
  fs: number;
  numBits: number;
  carrierFrequency: number;
  carrierAmplitude?: number;
  carrierPhaseDeg?: number;
  fskMarkFreq?: number;
  fskSpaceFreq?: number;
  qamOrder?: 4 | 16 | 64;
  coherent?: boolean;
  askThreshold?: number;
  /** Optional TX bits used SOLELY for post-recovery BER/SER evaluation, never for demodulating r(t). */
  referenceBits?: number[];
  /** Optional ideal symbol coordinates used solely for constellation error overlay. */
  referenceSymbols?: Array<{ i: number; q: number; symbol: string; bits: number[] }>;
}

export interface DigitalDemodulatorResult {
  scheme: DigitalModScheme;
  demodulated: Float64Array;
  recoveredBits: number[];
  recoveredWaveform: Float64Array;
  intermediates: Record<string, Float64Array>;
  constellation: DigitalModResult['constellation'];
  eyeTraces: Float64Array[];
  bitErrors: number;
  ber: number;
  symbolErrors: number;
  ser: number;
  symbolsCount: number;
  order: number;
}

/**
 * Pure digital modulator — produces passband modulated waveform r(t) = s(t) from bits.
 * Performs NO demodulation.
 */
export function modulateDigitalSignal(opts: DigitalModulatorParams): DigitalModulatorResult {
  const N = Math.max(128, opts.sampleCount);
  const fs = Math.max(256, opts.fs);
  const fc = Math.max(20, opts.carrierFrequency);
  const ac = Math.max(0.1, opts.carrierAmplitude);
  const phi0 = ((opts.carrierPhaseDeg ?? 0) * Math.PI) / 180;
  const fSpace = Math.max(10, opts.fskSpaceFreq ?? Math.max(20, fc * 0.65));
  const fMark = Math.max(15, opts.fskMarkFreq ?? fc * 1.45);
  const qamOrder: 4 | 16 | 64 = opts.scheme === 'QAM' ? (opts.qamOrder ?? 16) : 4;
  const bitsPerSymbol =
    opts.scheme === 'QPSK' ? 2 : opts.scheme === 'QAM' ? Math.round(Math.log2(qamOrder)) : 1;

  const rawBits = opts.bits.length > 0 ? opts.bits : [1, 0, 1, 0, 1, 0, 1, 1, 0];
  const bits = [...rawBits];
  while (bits.length % bitsPerSymbol !== 0) bits.push(0);

  const symbolsCount = Math.max(1, bits.length / bitsPerSymbol);
  const samplesPerSym = N / symbolsCount;
  const durationSec = N / fs;
  const symbolRateBaud = symbolsCount / durationSec;
  const bitRateBps = bits.length / durationSec;

  const carrier = new Float64Array(N);
  const carrierQ = new Float64Array(N);
  const modulated = new Float64Array(N);
  const intermediates: Record<string, Float64Array> = {};

  const bbI = new Float64Array(N);
  const bbQ = new Float64Array(N);
  const bbM0 = new Float64Array(N);
  const bbM1 = new Float64Array(N);
  const dpskDiffBits: number[] = [];
  const bpskIWave = new Float64Array(N);
  const bpskQWave = new Float64Array(N);
  const fskBranch0 = new Float64Array(N);
  const fskBranch1 = new Float64Array(N);
  const idealSymbols: Array<{ i: number; q: number; symbol: string; bits: number[] }> = [];

  for (let i = 0; i < N; i++) {
    const t = i / fs;
    carrier[i] = Math.cos(2 * Math.PI * fc * t + phi0);
    carrierQ[i] = -Math.sin(2 * Math.PI * fc * t + phi0);
  }

  // DPSK differential encoding: d_k = b_k XOR d_{k-1}
  if (opts.scheme === 'DPSK') {
    let prev = 0;
    for (let k = 0; k < bits.length; k++) {
      const d = bits[k] ^ prev;
      dpskDiffBits.push(d);
      prev = d;
    }
  }

  const levelsPerAxis = getQamLevels(qamOrder);
  const qamScale = ac / Math.max(1, levelsPerAxis[levelsPerAxis.length - 1]);
  const axisBits = Math.max(1, bitsPerSymbol / 2);

  for (let s = 0; s < symbolsCount; s++) {
    const symBits = bits.slice(s * bitsPerSymbol, (s + 1) * bitsPerSymbol);
    const iStart = Math.floor(s * samplesPerSym);
    const iEnd = Math.min(N, Math.floor((s + 1) * samplesPerSym));

    let symI = 0;
    let symQ = 0;
    const symLabel = symBits.join('');

    if (opts.scheme === 'ASK') {
      const b = symBits[0];
      symI = b ? ac : 0;
      for (let i = iStart; i < iEnd; i++) {
        bbI[i] = b ? 1 : 0;
        modulated[i] = (b ? ac : 0) * carrier[i];
      }
    } else if (opts.scheme === 'FSK') {
      const b = symBits[0];
      symI = b ? 0 : ac;
      symQ = b ? ac : 0;
      for (let i = iStart; i < iEnd; i++) {
        const t = i / fs;
        bbM0[i] = b === 0 ? 1 : 0;
        bbM1[i] = b === 1 ? 1 : 0;
        const c0 = ac * Math.cos(2 * Math.PI * fSpace * t + phi0);
        const c1 = ac * Math.cos(2 * Math.PI * fMark * t + phi0);
        fskBranch0[i] = bbM0[i] * c0;
        fskBranch1[i] = bbM1[i] * c1;
        modulated[i] = fskBranch0[i] + fskBranch1[i];
      }
    } else if (opts.scheme === 'BPSK') {
      const b = symBits[0];
      // PDF convention: Logic "0" -> +A cos(wc t) (0 deg), Logic "1" -> -A cos(wc t) (180 deg)
      const amp = b === 0 ? ac : -ac;
      symI = amp;
      for (let i = iStart; i < iEnd; i++) {
        bbI[i] = b === 0 ? 1 : -1;
        modulated[i] = amp * carrier[i];
      }
    } else if (opts.scheme === 'DPSK') {
      const d = dpskDiffBits[s];
      const amp = d === 0 ? ac : -ac;
      symI = amp;
      for (let i = iStart; i < iEnd; i++) {
        bbI[i] = d === 0 ? 1 : -1;
        modulated[i] = amp * carrier[i];
      }
    } else if (opts.scheme === 'QPSK') {
      const bOdd = symBits[0];
      const bEven = symBits[1];
      const iVal = bOdd === 0 ? ac / Math.SQRT2 : -ac / Math.SQRT2;
      const qVal = bEven === 0 ? ac / Math.SQRT2 : -ac / Math.SQRT2;
      symI = iVal;
      symQ = qVal;
      for (let i = iStart; i < iEnd; i++) {
        bbI[i] = bOdd === 0 ? 1 : -1;
        bbQ[i] = bEven === 0 ? 1 : -1;
        bpskIWave[i] = iVal * carrier[i];
        bpskQWave[i] = qVal * carrierQ[i];
        modulated[i] = bpskIWave[i] + bpskQWave[i];
      }
    } else if (opts.scheme === 'QAM') {
      let iRaw = 0;
      let qRaw = 0;
      for (let k = 0; k < axisBits; k++) {
        iRaw = (iRaw << 1) | symBits[k];
        qRaw = (qRaw << 1) | symBits[axisBits + k];
      }
      const iIdx = grayDecode(iRaw);
      const qIdx = grayDecode(qRaw);
      symI = levelsPerAxis[iIdx] * qamScale;
      symQ = levelsPerAxis[qIdx] * qamScale;
      for (let i = iStart; i < iEnd; i++) {
        bbI[i] = symI;
        bbQ[i] = symQ;
        bpskIWave[i] = symI * carrier[i];
        bpskQWave[i] = symQ * carrierQ[i];
        modulated[i] = bpskIWave[i] + bpskQWave[i];
      }
    }

    idealSymbols.push({ i: symI, q: symQ, symbol: symLabel, bits: symBits });
  }

  intermediates.bbI = bbI;
  intermediates.bbQ = bbQ;
  intermediates.bbM0 = bbM0;
  intermediates.bbM1 = bbM1;
  intermediates.fskBranch0 = fskBranch0;
  intermediates.fskBranch1 = fskBranch1;
  intermediates.bpskIWave = bpskIWave;
  intermediates.bpskQWave = bpskQWave;
  intermediates.carrierQ = carrierQ;

  return {
    scheme: opts.scheme,
    bits,
    carrier,
    carrierQ,
    modulated,
    intermediates,
    idealSymbols,
    symbolsCount,
    order: opts.scheme === 'QAM' ? qamOrder : opts.scheme === 'QPSK' ? 4 : 2,
    bitRateBps,
    symbolRateBaud,
  };
}

/**
 * Pure digital demodulator — operates STRICTLY on the incoming received passband samples r(t).
 * Does NOT re-modulate or depend on transmitter bits to make symbol decisions.
 */
export function demodulateDigitalSignal(
  received: Float64Array,
  opts: DigitalDemodulatorParams
): DigitalDemodulatorResult {
  const N = received.length;
  const fs = Math.max(256, opts.fs);
  const fc = Math.max(20, opts.carrierFrequency);
  const ac = Math.max(0.1, opts.carrierAmplitude ?? 2);
  const phi0 = ((opts.carrierPhaseDeg ?? 0) * Math.PI) / 180;
  const fSpace = Math.max(10, opts.fskSpaceFreq ?? Math.max(20, fc * 0.65));
  const fMark = Math.max(15, opts.fskMarkFreq ?? fc * 1.45);
  const coherent = opts.coherent !== false;
  const qamOrder: 4 | 16 | 64 = opts.scheme === 'QAM' ? (opts.qamOrder ?? 16) : 4;
  const bitsPerSymbol =
    opts.scheme === 'QPSK' ? 2 : opts.scheme === 'QAM' ? Math.round(Math.log2(qamOrder)) : 1;

  const numBits = Math.max(bitsPerSymbol, Math.round(opts.numBits));
  const paddedBits = Math.ceil(numBits / bitsPerSymbol) * bitsPerSymbol;
  const symbolsCount = Math.max(1, paddedBits / bitsPerSymbol);
  const samplesPerSym = N / symbolsCount;

  const carrier = new Float64Array(N);
  const carrierQ = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / fs;
    carrier[i] = Math.cos(2 * Math.PI * fc * t + phi0);
    carrierQ[i] = -Math.sin(2 * Math.PI * fc * t + phi0);
  }

  const levelsPerAxis = getQamLevels(qamOrder);
  const qamScale = ac / Math.max(1, levelsPerAxis[levelsPerAxis.length - 1]);
  const axisBits = Math.max(1, bitsPerSymbol / 2);

  const demodulated = new Float64Array(N);
  const demodI = new Float64Array(N);
  const demodQ = new Float64Array(N);
  const demodM0 = new Float64Array(N);
  const demodM1 = new Float64Array(N);
  const recoveredWaveform = new Float64Array(N);
  const recoveredBits: number[] = [];
  const constellation: DigitalModResult['constellation'] = [];
  let symbolErrors = 0;

  for (let s = 0; s < symbolsCount; s++) {
    const iStart = Math.floor(s * samplesPerSym);
    const iEnd = Math.min(N, Math.floor((s + 1) * samplesPerSym));
    const len = Math.max(1, iEnd - iStart);
    const refSym = opts.referenceSymbols?.[s];

    if (opts.scheme === 'ASK') {
      let sum = 0;
      for (let i = iStart; i < iEnd; i++) {
        const val = coherent ? 2 * received[i] * carrier[i] : Math.abs(received[i]) * (Math.PI / 2);
        demodI[i] = val;
        sum += val;
      }
      const avg = sum / len;
      const thresh = opts.askThreshold ?? ac * 0.5;
      const bitHat = avg > thresh ? 1 : 0;
      recoveredBits.push(bitHat);
      for (let i = iStart; i < iEnd; i++) {
        demodulated[i] = avg;
        recoveredWaveform[i] = bitHat;
      }
      constellation.push({
        i: avg,
        q: 0,
        idealI: refSym?.i ?? (bitHat ? ac : 0),
        idealQ: 0,
        symbol: refSym?.symbol ?? String(bitHat),
      });
      if (refSym && bitHat !== refSym.bits[0]) symbolErrors++;
    } else if (opts.scheme === 'FSK') {
      let i0 = 0;
      let q0 = 0;
      let i1 = 0;
      let q1 = 0;
      for (let i = iStart; i < iEnd; i++) {
        const t = i / fs;
        const c0 = Math.cos(2 * Math.PI * fSpace * t + phi0);
        const s0Sin = Math.sin(2 * Math.PI * fSpace * t + phi0);
        const c1 = Math.cos(2 * Math.PI * fMark * t + phi0);
        const s1Sin = Math.sin(2 * Math.PI * fMark * t + phi0);
        const rI0 = 2 * received[i] * c0;
        const rQ0 = 2 * received[i] * s0Sin;
        const rI1 = 2 * received[i] * c1;
        const rQ1 = 2 * received[i] * s1Sin;
        demodM0[i] = coherent ? rI0 : Math.hypot(rI0, rQ0);
        demodM1[i] = coherent ? rI1 : Math.hypot(rI1, rQ1);
        i0 += rI0;
        q0 += rQ0;
        i1 += rI1;
        q1 += rQ1;
      }
      // Coherent compares dual-branch LPF correlator outputs;
      // Non-coherent compares true quadrature envelope magnitudes (phase-invariant).
      const m0Score = coherent ? i0 / len : Math.hypot(i0 / len, q0 / len);
      const m1Score = coherent ? i1 / len : Math.hypot(i1 / len, q1 / len);
      const bitHat = m1Score > m0Score ? 1 : 0;
      recoveredBits.push(bitHat);
      for (let i = iStart; i < iEnd; i++) {
        demodulated[i] = m1Score - m0Score;
        recoveredWaveform[i] = bitHat;
      }
      constellation.push({
        i: m0Score,
        q: m1Score,
        idealI: refSym?.i ?? (bitHat ? 0 : ac),
        idealQ: refSym?.q ?? (bitHat ? ac : 0),
        symbol: refSym?.symbol ?? String(bitHat),
      });
      if (refSym && bitHat !== refSym.bits[0]) symbolErrors++;
    } else if (opts.scheme === 'BPSK') {
      let sum = 0;
      for (let i = iStart; i < iEnd; i++) {
        const mixed = 2 * received[i] * carrier[i];
        demodI[i] = mixed;
        sum += mixed;
      }
      const avg = sum / len;
      const bitHat = avg >= 0 ? 0 : 1;
      recoveredBits.push(bitHat);
      for (let i = iStart; i < iEnd; i++) {
        demodulated[i] = avg;
        recoveredWaveform[i] = bitHat;
      }
      constellation.push({
        i: avg,
        q: 0,
        idealI: refSym?.i ?? (bitHat === 0 ? ac : -ac),
        idealQ: 0,
        symbol: refSym?.symbol ?? String(bitHat),
      });
      if (refSym && bitHat !== refSym.bits[0]) symbolErrors++;
    } else if (opts.scheme === 'DPSK') {
      const prevStart = Math.floor(Math.max(0, s - 1) * samplesPerSym);
      let sum = 0;
      for (let i = iStart; i < iEnd; i++) {
        const prevIdx = s === 0 ? i : Math.min(N - 1, prevStart + (i - iStart));
        const refVal = s === 0 ? carrier[i] : received[prevIdx];
        const mixed = 2 * received[i] * refVal;
        demodI[i] = mixed;
        sum += mixed;
      }
      const avg = sum / len;
      const bitHat = avg >= 0 ? 0 : 1;
      recoveredBits.push(bitHat);
      let iEst = 0;
      for (let i = iStart; i < iEnd; i++) iEst += 2 * received[i] * carrier[i];
      iEst /= len;
      for (let i = iStart; i < iEnd; i++) {
        demodulated[i] = avg;
        recoveredWaveform[i] = bitHat;
      }
      constellation.push({
        i: iEst,
        q: 0,
        idealI: refSym?.i ?? (iEst >= 0 ? ac : -ac),
        idealQ: 0,
        symbol: refSym?.symbol ?? String(bitHat),
      });
      if (refSym && bitHat !== refSym.bits[0]) symbolErrors++;
    } else if (opts.scheme === 'QPSK') {
      let sumI = 0;
      let sumQ = 0;
      for (let i = iStart; i < iEnd; i++) {
        const mi = 2 * received[i] * carrier[i];
        const mq = 2 * received[i] * carrierQ[i];
        demodI[i] = mi;
        demodQ[i] = mq;
        sumI += mi;
        sumQ += mq;
      }
      const iHat = sumI / len;
      const qHat = sumQ / len;
      const bOddHat = iHat >= 0 ? 0 : 1;
      const bEvenHat = qHat >= 0 ? 0 : 1;
      recoveredBits.push(bOddHat, bEvenHat);
      for (let i = iStart; i < iEnd; i++) {
        demodulated[i] = iHat;
        recoveredWaveform[i] = i < iStart + len / 2 ? bOddHat : bEvenHat;
      }
      constellation.push({
        i: iHat,
        q: qHat,
        idealI: refSym?.i ?? (bOddHat === 0 ? ac / Math.SQRT2 : -ac / Math.SQRT2),
        idealQ: refSym?.q ?? (bEvenHat === 0 ? ac / Math.SQRT2 : -ac / Math.SQRT2),
        symbol: refSym?.symbol ?? `${bOddHat}${bEvenHat}`,
      });
      if (refSym && (bOddHat !== refSym.bits[0] || bEvenHat !== refSym.bits[1])) symbolErrors++;
    } else if (opts.scheme === 'QAM') {
      let sumI = 0;
      let sumQ = 0;
      for (let i = iStart; i < iEnd; i++) {
        const mi = 2 * received[i] * carrier[i];
        const mq = 2 * received[i] * carrierQ[i];
        demodI[i] = mi;
        demodQ[i] = mq;
        sumI += mi;
        sumQ += mq;
      }
      const iHat = sumI / len;
      const qHat = sumQ / len;
      const nearI = nearestLevel(iHat / qamScale, levelsPerAxis);
      const nearQ = nearestLevel(qHat / qamScale, levelsPerAxis);
      const iGray = grayEncode(nearI.idx);
      const qGray = grayEncode(nearQ.idx);
      const decBits: number[] = [];
      for (let k = axisBits - 1; k >= 0; k--) decBits.push((iGray >> k) & 1);
      for (let k = axisBits - 1; k >= 0; k--) decBits.push((qGray >> k) & 1);
      recoveredBits.push(...decBits);
      for (let i = iStart; i < iEnd; i++) {
        demodulated[i] = iHat;
        const subSlot = Math.min(decBits.length - 1, Math.floor(((i - iStart) / len) * decBits.length));
        recoveredWaveform[i] = decBits[subSlot];
      }
      constellation.push({
        i: iHat,
        q: qHat,
        idealI: refSym?.i ?? nearI.level * qamScale,
        idealQ: refSym?.q ?? nearQ.level * qamScale,
        symbol: refSym?.symbol ?? decBits.join(''),
      });
      if (refSym && decBits.some((b, idx) => b !== refSym.bits[idx])) symbolErrors++;
    }
  }

  // Evaluate BER/SER only if reference TX bits were provided
  let bitErrors = 0;
  let ber = 0;
  let ser = 0;
  if (opts.referenceBits && opts.referenceBits.length > 0) {
    const compareLen = Math.min(opts.referenceBits.length, recoveredBits.length);
    for (let i = 0; i < compareLen; i++) {
      if (recoveredBits[i] !== opts.referenceBits[i]) bitErrors++;
    }
    ber = compareLen > 0 ? bitErrors / compareLen : 0;
    if (!opts.referenceSymbols) {
      symbolErrors = 0;
      for (let s = 0; s < symbolsCount; s++) {
        let err = false;
        for (let k = 0; k < bitsPerSymbol; k++) {
          const idx = s * bitsPerSymbol + k;
          if (idx < compareLen && recoveredBits[idx] !== opts.referenceBits[idx]) {
            err = true;
            break;
          }
        }
        if (err) symbolErrors++;
      }
    }
    ser = symbolsCount > 0 ? symbolErrors / symbolsCount : 0;
  }

  // Build eye diagram traces spanning 2 symbol periods from demodulated baseband
  const eyeLen = Math.max(24, Math.min(96, Math.round(samplesPerSym * 2)));
  const eyeTraces: Float64Array[] = [];
  const smoothed = new Float64Array(N);
  const win = Math.max(3, Math.floor(samplesPerSym * 0.25));
  let acc = 0;
  for (let i = 0; i < N; i++) {
    const src = opts.scheme === 'FSK' ? demodM1[i] - demodM0[i] : demodI[i];
    acc += src;
    if (i >= win) {
      const oldSrc = opts.scheme === 'FSK' ? demodM1[i - win] - demodM0[i - win] : demodI[i - win];
      acc -= oldSrc;
      smoothed[i] = acc / win;
    } else {
      smoothed[i] = acc / (i + 1);
    }
  }
  const maxTraces = Math.min(18, Math.max(1, symbolsCount - 1));
  for (let t = 0; t < maxTraces; t++) {
    const startIdx = Math.floor(t * samplesPerSym);
    const trace = new Float64Array(eyeLen);
    for (let j = 0; j < eyeLen; j++) {
      const srcPos = startIdx + Math.round((j / Math.max(1, eyeLen - 1)) * (samplesPerSym * 2));
      trace[j] = smoothed[Math.min(N - 1, srcPos)];
    }
    eyeTraces.push(trace);
  }

  return {
    scheme: opts.scheme,
    demodulated,
    recoveredBits,
    recoveredWaveform,
    intermediates: {
      demodI,
      demodQ,
      demodM0,
      demodM1,
      smoothed,
    },
    constellation,
    eyeTraces,
    bitErrors,
    ber,
    symbolErrors,
    ser,
    symbolsCount,
    order: opts.scheme === 'QAM' ? qamOrder : opts.scheme === 'QPSK' ? 4 : 2,
  };
}

/** Dedicated BFSK modulator helper: Φ_BFSK(t) = m_0(t)cos(ω_c0 t) + m_1(t)cos(ω_c1 t). */
export function modulateFsk(opts: Omit<DigitalModulatorParams, 'scheme'>): DigitalModulatorResult {
  return modulateDigitalSignal({ ...opts, scheme: 'FSK' });
}

/** Dedicated BFSK demodulator helper: operates solely on received samples r(t). */
export function demodulateFsk(
  received: Float64Array,
  opts: Omit<DigitalDemodulatorParams, 'scheme'>
): DigitalDemodulatorResult {
  return demodulateDigitalSignal(received, { ...opts, scheme: 'FSK' });
}

/**
 * Full end-to-end digital modulation + AWGN channel + demodulation simulation
 * composed cleanly from independent modulateDigitalSignal() and demodulateDigitalSignal().
 */
export function simulateDigitalLink(opts: DigitalModOptions): DigitalModResult {
  const mod = modulateDigitalSignal({
    scheme: opts.scheme,
    bits: opts.bits,
    fs: opts.fs,
    sampleCount: opts.sampleCount,
    carrierAmplitude: opts.carrierAmplitude,
    carrierFrequency: opts.carrierFrequency,
    carrierPhaseDeg: opts.carrierPhaseDeg,
    fskMarkFreq: opts.fskMarkFreq,
    fskSpaceFreq: opts.fskSpaceFreq,
    qamOrder: opts.qamOrder,
  });

  const N = mod.modulated.length;
  const received = new Float64Array(N);
  let sigPower = 0;
  for (let i = 0; i < N; i++) sigPower += mod.modulated[i] * mod.modulated[i];
  sigPower /= Math.max(1, N);

  const rand = createMulberry32(opts.noiseSeed ?? 42);
  const snrDb = opts.snrDb ?? 18;
  const noiseStd =
    opts.noiseEnabled !== false
      ? Math.sqrt(Math.max(1e-9, sigPower) / Math.pow(10, snrDb / 10))
      : 0;

  for (let i = 0; i < N; i++) {
    received[i] = mod.modulated[i] + noiseStd * gaussianRandom(rand);
  }

  const demod = demodulateDigitalSignal(received, {
    scheme: opts.scheme,
    fs: Math.max(256, opts.fs),
    numBits: mod.bits.length,
    carrierFrequency: opts.carrierFrequency,
    carrierAmplitude: opts.carrierAmplitude,
    carrierPhaseDeg: opts.carrierPhaseDeg,
    fskMarkFreq: opts.fskMarkFreq,
    fskSpaceFreq: opts.fskSpaceFreq,
    qamOrder: opts.qamOrder,
    coherent: opts.coherent,
    referenceBits: mod.bits,
    referenceSymbols: mod.idealSymbols,
  });

  return {
    scheme: opts.scheme,
    bits: mod.bits,
    carrier: mod.carrier,
    modulated: mod.modulated,
    received,
    demodulated: demod.demodulated,
    recoveredBits: demod.recoveredBits,
    recoveredWaveform: demod.recoveredWaveform,
    intermediates: {
      ...mod.intermediates,
      ...demod.intermediates,
    },
    constellation: demod.constellation,
    eyeTraces: demod.eyeTraces,
    bitErrors: demod.bitErrors,
    ber: demod.ber,
    symbolErrors: demod.symbolErrors,
    ser: demod.ser,
    symbolsCount: mod.symbolsCount,
    order: mod.order,
    bitRateBps: mod.bitRateBps,
    symbolRateBaud: mod.symbolRateBaud,
  };
}

/** Helper to wrap a Float64Array into a valid SignalData object. */
export function buildDigitalSignalData(
  id: string,
  label: string,
  equation: string,
  samples: Float64Array,
  time: Float64Array,
  fs: number,
  domainHint: SignalData['metadata']['domainHint'] = 'digital',
  units = 'V',
  extra?: Partial<SignalData>
): SignalData {
  return {
    samples,
    time,
    fs,
    metadata: {
      id,
      label,
      equation,
      units,
      domainHint,
    },
    ...extra,
  };
}
