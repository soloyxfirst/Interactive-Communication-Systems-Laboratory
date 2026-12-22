/**
 * Pure 2D Spatial-Frequency FFT (Radix-2 Cooley-Tukey) for video frame image analysis.
 * Supports aspect-ratio-preserving adaptive resolutions up to a 1040x1040 boundary
 * and independent rectangular power-of-two zero-padding per axis.
 */

export type VideoQualityMode = 'high' | 'balanced' | 'performance';

export interface AdaptiveVideoDimensions {
  origWidth: number;
  origHeight: number;
  procWidth: number;
  procHeight: number;
  fftWidth: number;
  fftHeight: number;
  aspectRatio: number;
  maxBoundary: number;
  quality: VideoQualityMode;
}

export interface SpatialFftResult {
  size: number; // max(paddedWidth, paddedHeight) for backward compatibility
  width: number; // padded FFT width
  height: number; // padded FFT height
  procWidth: number;
  procHeight: number;
  origWidth: number;
  origHeight: number;
  aspectRatio: number;
  /** Centered log10(1 + |F(u,v)|) normalized to [0, 1], row-major [height * width] */
  magnitudeNorm: Float32Array;
  /** Raw centered magnitude |F(u,v)|, row-major [height * width] */
  rawMagnitude: Float32Array;
  /** Radial spatial frequency energy profile (cycles/frame) */
  radialEnergy: number[];
  dcEnergyRatio: number;
  highFreqEnergyRatio: number;
}

const QUALITY_BOUNDARY: Record<VideoQualityMode, { maxDim: number; maxFftSide: number }> = {
  high: { maxDim: 1040, maxFftSide: 256 },
  balanced: { maxDim: 520, maxFftSide: 128 },
  performance: { maxDim: 260, maxFftSide: 64 },
};

function nextPow2(v: number): number {
  let p = 1;
  while (p < v) p <<= 1;
  return p;
}

/**
 * Computes aspect-ratio-preserving processing dimensions within the max boundary (1040x1040 in High mode).
 * Never enlarges videos that are already smaller than the boundary.
 */
export function computeAdaptiveVideoResolution(
  origWidth: number,
  origHeight: number,
  quality: VideoQualityMode = 'high'
): AdaptiveVideoDimensions {
  const safeW = Math.max(1, Math.round(origWidth || 64));
  const safeH = Math.max(1, Math.round(origHeight || 64));
  const { maxDim, maxFftSide } = QUALITY_BOUNDARY[quality] ?? QUALITY_BOUNDARY.high;

  const scale = Math.min(1, maxDim / Math.max(safeW, safeH));
  const procWidth = Math.max(2, Math.round(safeW * scale));
  const procHeight = Math.max(2, Math.round(safeH * scale));

  // Scale proportionally into an FFT working grid capped at maxFftSide, then zero-pad each axis independently
  const fftScale = Math.min(1, maxFftSide / Math.max(procWidth, procHeight));
  const rawFftW = Math.max(4, Math.round(procWidth * fftScale));
  const rawFftH = Math.max(4, Math.round(procHeight * fftScale));
  const fftWidth = Math.min(maxFftSide, nextPow2(rawFftW));
  const fftHeight = Math.min(maxFftSide, nextPow2(rawFftH));

  return {
    origWidth: safeW,
    origHeight: safeH,
    procWidth,
    procHeight,
    fftWidth,
    fftHeight,
    aspectRatio: safeW / safeH,
    maxBoundary: maxDim,
    quality,
  };
}

function fft1d(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
}

/**
 * Computes a rectangular, aspect-ratio-preserving 2D DFT magnitude spectrum from any grayscale buffer.
 * Zero-pads each axis independently to its power-of-two FFT grid without distorting the image.
 */
export function computeAdaptiveSpatialFft2D(
  gray: Float64Array,
  procWidth: number,
  procHeight: number,
  quality: VideoQualityMode = 'high',
  origWidth = procWidth,
  origHeight = procHeight
): SpatialFftResult {
  const { maxFftSide } = QUALITY_BOUNDARY[quality] ?? QUALITY_BOUNDARY.high;
  const srcW = Math.max(1, Math.round(procWidth));
  const srcH = Math.max(1, Math.round(procHeight));

  // Maintain exact aspect ratio while fitting active region inside maxFftSide
  const downScale = Math.min(1, maxFftSide / Math.max(srcW, srcH));
  const actW = Math.max(4, Math.round(srcW * downScale));
  const actH = Math.max(4, Math.round(srcH * downScale));
  const W = Math.min(maxFftSide, Math.max(8, nextPow2(actW)));
  const H = Math.min(maxFftSide, Math.max(8, nextPow2(actH)));

  const re = new Float64Array(W * H);
  const im = new Float64Array(W * H);

  // Center the active windowed frame inside zero-padded rectangular FFT canvas
  const offX = Math.floor((W - actW) / 2);
  const offY = Math.floor((H - actH) / 2);

  for (let y = 0; y < actH; y++) {
    const wy = 0.5 - 0.5 * Math.cos((2 * Math.PI * y) / Math.max(1, actH - 1));
    const sy = Math.min(srcH - 1, Math.floor(((y + 0.5) / actH) * srcH));
    for (let x = 0; x < actW; x++) {
      const wx = 0.5 - 0.5 * Math.cos((2 * Math.PI * x) / Math.max(1, actW - 1));
      const sx = Math.min(srcW - 1, Math.floor(((x + 0.5) / actW) * srcW));
      const px = gray[sy * srcW + sx] ?? 0;
      const dx = x + offX;
      const dy = y + offY;
      const shift = (dx + dy) % 2 === 0 ? 1 : -1;
      re[dy * W + dx] = px * wx * wy * shift;
    }
  }

  // Row FFTs (length W)
  const rowRe = new Float64Array(W);
  const rowIm = new Float64Array(W);
  for (let y = 0; y < H; y++) {
    const off = y * W;
    for (let x = 0; x < W; x++) {
      rowRe[x] = re[off + x];
      rowIm[x] = im[off + x];
    }
    fft1d(rowRe, rowIm);
    for (let x = 0; x < W; x++) {
      re[off + x] = rowRe[x];
      im[off + x] = rowIm[x];
    }
  }

  // Column FFTs (length H)
  const colRe = new Float64Array(H);
  const colIm = new Float64Array(H);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      colRe[y] = re[y * W + x];
      colIm[y] = im[y * W + x];
    }
    fft1d(colRe, colIm);
    for (let y = 0; y < H; y++) {
      re[y * W + x] = colRe[y];
      im[y * W + x] = colIm[y];
    }
  }

  const rawMagnitude = new Float32Array(W * H);
  const logMag = new Float32Array(W * H);
  let maxLog = 1e-6;
  let totalEnergy = 0;
  let dcEnergy = 0;
  let highFreqEnergy = 0;
  const cx = W / 2;
  const cy = H / 2;
  const maxR = Math.ceil(Math.max(cx, cy));
  const radialSum = new Float64Array(maxR);
  const radialCnt = new Int32Array(maxR);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const mag = Math.hypot(re[idx], im[idx]);
      rawMagnitude[idx] = mag;
      const lm = Math.log10(1 + mag);
      logMag[idx] = lm;
      if (lm > maxLog) maxLog = lm;

      const r = Math.hypot(x - cx, y - cy);
      const rNorm = Math.hypot((x - cx) / Math.max(1, cx), (y - cy) / Math.max(1, cy));
      const e = mag * mag;
      totalEnergy += e;
      if (r <= 2) dcEnergy += e;
      if (rNorm >= 0.4) highFreqEnergy += e;

      const rBin = Math.min(maxR - 1, Math.floor(r));
      radialSum[rBin] += mag;
      radialCnt[rBin]++;
    }
  }

  const magnitudeNorm = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    magnitudeNorm[i] = logMag[i] / maxLog;
  }

  const radialEnergy: number[] = [];
  for (let b = 0; b < maxR; b++) {
    radialEnergy.push(radialCnt[b] > 0 ? radialSum[b] / radialCnt[b] : 0);
  }

  return {
    size: Math.max(W, H),
    width: W,
    height: H,
    procWidth: srcW,
    procHeight: srcH,
    origWidth: origWidth,
    origHeight: origHeight,
    aspectRatio: origWidth / Math.max(1, origHeight),
    magnitudeNorm,
    rawMagnitude,
    radialEnergy,
    dcEnergyRatio: totalEnergy > 0 ? dcEnergy / totalEnergy : 0,
    highFreqEnergyRatio: totalEnergy > 0 ? highFreqEnergy / totalEnergy : 0,
  };
}

/**
 * Legacy wrapper for square power-of-two grayscale buffers of size N x N.
 */
export function computeSpatialFft2D(gray: Float64Array, size: number): SpatialFftResult {
  return computeAdaptiveSpatialFft2D(gray, size, size, 'high', size, size);
}
