import type { SignalData } from '../dsp/types';
import { computeSignalStats } from '../lab/engine';

export interface SignalComparisonMetrics {
  mse: number;
  rmse: number;
  correlation: number;
  amplitudeDiffV: number;
  dominantFreqDiffHz: number;
  actualPeakV: number;
  expectedPeakV: number;
  actualFreqHz: number;
  expectedFreqHz: number;
  ber?: number;
  status: 'match' | 'partial' | 'needs-work';
}

/**
 * Compares an actual output signal against an expected reference signal
 * using aligned AC waveform metrics (MSE, RMSE, correlation, peak difference, dominant frequency error).
 */
export function compareSignals(
  actual: SignalData,
  expected: SignalData
): SignalComparisonMetrics {
  const n = Math.min(actual.samples.length, expected.samples.length);
  if (n === 0) {
    return {
      mse: 0,
      rmse: 0,
      correlation: 0,
      amplitudeDiffV: 0,
      dominantFreqDiffHz: 0,
      actualPeakV: 0,
      expectedPeakV: 0,
      actualFreqHz: 0,
      expectedFreqHz: 0,
      status: 'needs-work',
    };
  }

  let meanA = 0;
  let meanE = 0;
  for (let i = 0; i < n; i++) {
    meanA += actual.samples[i];
    meanE += expected.samples[i];
  }
  meanA /= n;
  meanE /= n;

  let errSq = 0;
  let num = 0;
  let denA = 0;
  let denE = 0;
  for (let i = 0; i < n; i++) {
    const da = actual.samples[i] - meanA;
    const de = expected.samples[i] - meanE;
    const rawDiff = actual.samples[i] - expected.samples[i];
    errSq += rawDiff * rawDiff;
    num += da * de;
    denA += da * da;
    denE += de * de;
  }

  const mse = errSq / n;
  const rmse = Math.sqrt(mse);
  const correlation =
    denA > 1e-12 && denE > 1e-12 ? Math.max(-1, Math.min(1, num / Math.sqrt(denA * denE))) : 0;

  const statsA = computeSignalStats(actual);
  const statsE = computeSignalStats(expected);
  const amplitudeDiffV = Math.abs(statsA.peakV - statsE.peakV);
  const dominantFreqDiffHz = Math.abs(statsA.dominantFreqHz - statsE.dominantFreqHz);

  const status: SignalComparisonMetrics['status'] =
    Math.abs(correlation) >= 0.85 || (statsE.peakV > 0 && rmse / statsE.peakV < 0.25)
      ? 'match'
      : Math.abs(correlation) >= 0.5
        ? 'partial'
        : 'needs-work';

  return {
    mse,
    rmse,
    correlation,
    amplitudeDiffV,
    dominantFreqDiffHz,
    actualPeakV: statsA.peakV,
    expectedPeakV: statsE.peakV,
    actualFreqHz: statsA.dominantFreqHz,
    expectedFreqHz: statsE.dominantFreqHz,
    ber: actual.ber,
    status,
  };
}

export function buildReferenceSignalFromParams(
  kind: 'sine' | 'am' | 'dsb' | 'fm' | 'sampled' | 'quantized' | 'binary' | 'filtered',
  time: Float64Array,
  fs: number,
  amp = 1,
  freqHz = 1000
): SignalData {
  const n = time.length;
  const samples = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = time[i];
    if (kind === 'binary') {
      samples[i] = Math.sin(2 * Math.PI * freqHz * t) >= 0 ? amp : 0;
    } else if (kind === 'am') {
      samples[i] = amp * (1 + 0.8 * Math.sin(2 * Math.PI * freqHz * t)) * Math.cos(2 * Math.PI * 15000 * t);
    } else if (kind === 'dsb') {
      samples[i] = amp * Math.sin(2 * Math.PI * freqHz * t) * Math.cos(2 * Math.PI * 15000 * t);
    } else if (kind === 'fm') {
      samples[i] = amp * Math.cos(2 * Math.PI * 15000 * t + 2 * Math.sin(2 * Math.PI * freqHz * t));
    } else {
      samples[i] = amp * Math.sin(2 * Math.PI * freqHz * t);
    }
  }
  return {
    samples,
    time,
    fs,
    metadata: {
      id: `ref_${kind}`,
      label: `Expected Reference (${kind.toUpperCase()})`,
      equation: kind === 'binary' ? 'b_ref(t)' : `x_ref(t) = ${amp.toFixed(1)} sin(2π·${freqHz}t)`,
      units: 'V',
      domainHint: kind === 'am' || kind === 'dsb' || kind === 'fm' ? 'passband' : 'baseband',
    },
  };
}
