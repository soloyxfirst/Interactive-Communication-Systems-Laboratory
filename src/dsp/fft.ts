import type { STFTResult, SignalData, SpectrumResult, WindowFunctionType } from './types';

export function buildWindow(length: number, type: WindowFunctionType): Float64Array {
  const win = new Float64Array(length);
  if (length <= 1) {
    if (length === 1) win[0] = 1;
    return win;
  }
  for (let n = 0; n < length; n++) {
    const ratio = n / (length - 1);
    switch (type) {
      case 'rectangular':
        win[n] = 1;
        break;
      case 'hann':
        win[n] = 0.5 * (1 - Math.cos(2 * Math.PI * ratio));
        break;
      case 'hamming':
        win[n] = 0.54 - 0.46 * Math.cos(2 * Math.PI * ratio);
        break;
      case 'blackman':
        win[n] =
          0.42 - 0.5 * Math.cos(2 * Math.PI * ratio) + 0.08 * Math.cos(4 * Math.PI * ratio);
        break;
    }
  }
  return win;
}

/**
 * In-place Radix-2 Cooley-Tukey FFT.
 * `re` and `im` must have power-of-2 length.
 */
export function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n <= 1) return;

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = re[i];
      const ti = im[i];
      re[i] = re[j];
      im[i] = im[j];
      re[j] = tr;
      im[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Butterfly stages
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angleStep = (-2 * Math.PI) / size;
    const wStepRe = Math.cos(angleStep);
    const wStepIm = Math.sin(angleStep);

    for (let start = 0; start < n; start += size) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;
        const tRe = wRe * re[oddIdx] - wIm * im[oddIdx];
        const tIm = wRe * im[oddIdx] + wIm * re[oddIdx];

        re[oddIdx] = re[evenIdx] - tRe;
        im[oddIdx] = im[evenIdx] - tIm;
        re[evenIdx] += tRe;
        im[evenIdx] += tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
}

export function ifftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 0; i < n; i++) {
    im[i] = -im[i];
  }
  fftInPlace(re, im);
  for (let i = 0; i < n; i++) {
    re[i] /= n;
    im[i] = -im[i] / n;
  }
}

export function nextPowerOfTwo(v: number): number {
  let p = 1;
  while (p < v) p <<= 1;
  return p;
}

export function computeSpectrum(
  signal: SignalData,
  fftSize = 2048,
  windowType: WindowFunctionType = 'hann'
): SpectrumResult {
  const nfft = nextPowerOfTwo(Math.max(64, fftSize));
  const useLen = Math.min(signal.samples.length, nfft);
  const win = buildWindow(useLen, windowType);

  let coherentGain = 0;
  for (let i = 0; i < useLen; i++) {
    coherentGain += win[i];
  }
  if (coherentGain <= 0) coherentGain = useLen;

  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  for (let i = 0; i < useLen; i++) {
    re[i] = signal.samples[i] * win[i];
  }

  fftInPlace(re, im);

  const halfBins = nfft / 2 + 1;
  const frequencies = new Float64Array(halfBins);
  const magnitudesLinear = new Float64Array(halfBins);
  const magnitudesDb = new Float64Array(halfBins);
  const phasesRad = new Float64Array(halfBins);
  const psd = new Float64Array(halfBins);

  let peakFreqHz = 0;
  let peakMagnitude = 0;
  let totalPower = 0;

  for (let k = 0; k < halfBins; k++) {
    frequencies[k] = (k * signal.fs) / nfft;
    const magRaw = Math.hypot(re[k], im[k]);
    // Single-sided amplitude scaling (DC & Nyquist un-doubled)
    const scale = k === 0 || k === nfft / 2 ? 1 / coherentGain : 2 / coherentGain;
    const mag = magRaw * scale;
    magnitudesLinear[k] = mag;
    magnitudesDb[k] = 20 * Math.log10(Math.max(mag, 1e-7));
    phasesRad[k] = mag > 1e-5 ? Math.atan2(im[k], re[k]) : 0;

    const binPower = mag * mag * (k === 0 || k === nfft / 2 ? 1 : 0.5);
    psd[k] = binPower / (signal.fs / nfft);
    totalPower += binPower;

    if (k > 0 && mag > peakMagnitude) {
      peakMagnitude = mag;
      peakFreqHz = frequencies[k];
    }
  }

  // Estimate 99% occupied bandwidth
  let occupiedBandwidthHz = 0;
  if (totalPower > 1e-12) {
    let lowIdx = 0;
    let highIdx = halfBins - 1;
    let cum = 0;
    for (let k = 0; k < halfBins; k++) {
      const p = magnitudesLinear[k] * magnitudesLinear[k] * (k === 0 || k === nfft / 2 ? 1 : 0.5);
      cum += p;
      if (cum <= totalPower * 0.005) {
        lowIdx = k;
      }
      if (cum >= totalPower * 0.995) {
        highIdx = k;
        break;
      }
    }
    occupiedBandwidthHz = Math.max(0, frequencies[highIdx] - frequencies[lowIdx]);
  }

  return {
    frequencies,
    magnitudesLinear,
    magnitudesDb,
    phasesRad,
    psd,
    peakFreqHz,
    peakMagnitude,
    occupiedBandwidthHz,
    totalPower,
  };
}

export function computeSTFT(
  signal: SignalData,
  options?: {
    windowSize?: number;
    overlapRatio?: number;
    fftSize?: number;
    windowType?: WindowFunctionType;
  }
): STFTResult {
  const windowSize = Math.min(signal.samples.length, Math.max(32, options?.windowSize ?? 256));
  const overlapRatio = Math.min(0.9, Math.max(0, options?.overlapRatio ?? 0.75));
  const hopSize = Math.max(1, Math.round(windowSize * (1 - overlapRatio)));
  const nfft = nextPowerOfTwo(Math.max(windowSize, options?.fftSize ?? 256));
  const windowType = options?.windowType ?? 'hann';

  const win = buildWindow(windowSize, windowType);
  let coherentGain = 0;
  for (let i = 0; i < windowSize; i++) coherentGain += win[i];
  if (coherentGain <= 0) coherentGain = windowSize;

  const numFrames = Math.max(1, Math.floor((signal.samples.length - windowSize) / hopSize) + 1);
  const numFreqBins = nfft / 2 + 1;

  const times = new Float64Array(numFrames);
  const frequencies = new Float64Array(numFreqBins);
  const magnitudes = new Float64Array(numFrames * numFreqBins);
  const magnitudesDb = new Float64Array(numFrames * numFreqBins);

  for (let k = 0; k < numFreqBins; k++) {
    frequencies[k] = (k * signal.fs) / nfft;
  }

  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);

  for (let frame = 0; frame < numFrames; frame++) {
    const start = frame * hopSize;
    times[frame] = (start + windowSize / 2) / signal.fs;

    re.fill(0);
    im.fill(0);
    for (let i = 0; i < windowSize; i++) {
      const idx = start + i;
      re[i] = idx < signal.samples.length ? signal.samples[idx] * win[i] : 0;
    }

    fftInPlace(re, im);

    const rowOffset = frame * numFreqBins;
    for (let k = 0; k < numFreqBins; k++) {
      const scale = k === 0 || k === nfft / 2 ? 1 / coherentGain : 2 / coherentGain;
      const mag = Math.hypot(re[k], im[k]) * scale;
      magnitudes[rowOffset + k] = mag;
      magnitudesDb[rowOffset + k] = 20 * Math.log10(Math.max(mag, 1e-6));
    }
  }

  return {
    times,
    frequencies,
    magnitudes,
    magnitudesDb,
    numTimeFrames: numFrames,
    numFreqBins,
    timeResolutionSec: windowSize / signal.fs,
    freqResolutionHz: signal.fs / nfft,
  };
}
