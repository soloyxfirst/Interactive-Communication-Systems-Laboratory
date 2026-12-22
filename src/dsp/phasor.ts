import { computeSpectrum } from './fft';
import type { PhasorAnalysis, PhasorComponent, SignalData } from './types';

/**
 * Extracts dominant sinusoidal phasors from a signal and evaluates whether
 * steady-state phasor representation is physically meaningful.
 */
export function analyzePhasors(signal: SignalData): PhasorAnalysis {
  if (signal.iqConstellation && signal.iqConstellation.length > 0) {
    const components: PhasorComponent[] = signal.iqConstellation.slice(0, 16).map((pt, idx) => {
      const mag = Math.hypot(pt.i, pt.q);
      const rad = Math.atan2(pt.q, pt.i);
      return {
        frequencyHz: signal.metadata.carrierFreqHz ?? 0,
        magnitude: mag,
        phaseRad: rad,
        phaseDeg: (rad * 180) / Math.PI,
        real: pt.i,
        imag: pt.q,
        label: pt.symbol ? `Sym ${pt.symbol}` : `S${idx}`,
      };
    });

    return {
      applicability: 'iq-constellation',
      explanation:
        'Digital QAM/PSK/ASK signals map each symbol interval onto a 2D I/Q constellation plane where amplitude and carrier phase define distinct symbol states.',
      components,
      dominantFrequencyHz: signal.metadata.carrierFreqHz ?? 0,
    };
  }

  if (signal.metadata.domainHint === 'noise') {
    return {
      applicability: 'broadband-non-sinusoidal',
      explanation:
        'Phasor analysis is NOT meaningful for stochastic broadband noise because energy is spread continuously across frequencies with random, non-stationary phase.',
      components: [],
      dominantFrequencyHz: 0,
    };
  }

  const spec = computeSpectrum(signal, 2048, 'hann');
  const n = spec.frequencies.length;

  // Find local spectral peaks above 6% of global peak
  const threshold = Math.max(spec.peakMagnitude * 0.06, 1e-4);
  const peaks: PhasorComponent[] = [];

  for (let k = 1; k < n - 1; k++) {
    const mag = spec.magnitudesLinear[k];
    if (
      mag > threshold &&
      mag >= spec.magnitudesLinear[k - 1] &&
      mag >= spec.magnitudesLinear[k + 1]
    ) {
      const phaseRad = spec.phasesRad[k];
      peaks.push({
        frequencyHz: spec.frequencies[k],
        magnitude: mag,
        phaseRad,
        phaseDeg: (phaseRad * 180) / Math.PI,
        real: mag * Math.cos(phaseRad),
        imag: mag * Math.sin(phaseRad),
        label: `${spec.frequencies[k].toFixed(1)} Hz`,
      });
    }
  }

  peaks.sort((a, b) => b.magnitude - a.magnitude);
  const topPeaks = peaks.slice(0, 7);

  // Check if broadband (e.g. chirp, wideband noise, pulse train with many harmonics)
  if (topPeaks.length === 0) {
    return {
      applicability: 'broadband-non-sinusoidal',
      explanation:
        'No dominant steady-state sinusoidal tone detected. Conventional single-frequency phasor diagrams apply strictly to sinusoidal steady-state signals.',
      components: [],
      dominantFrequencyHz: 0,
    };
  }

  const topPower = topPeaks.reduce((s, p) => s + 0.5 * p.magnitude * p.magnitude, 0);
  const powerRatio = topPower / Math.max(spec.totalPower, 1e-12);

  if (powerRatio < 0.55 && topPeaks.length >= 5) {
    return {
      applicability: 'broadband-non-sinusoidal',
      explanation:
        'Signal energy is spread across a broadband or time-varying spectrum (e.g., chirp, impulse, or heavy noise). Only the top spectral projections are shown for reference; steady-state phasor representation is approximate.',
      components: topPeaks,
      dominantFrequencyHz: topPeaks[0].frequencyHz,
    };
  }

  if (topPeaks.length === 1) {
    return {
      applicability: 'single-tone',
      explanation:
        'Pure sinusoidal steady-state signal: represented exactly by a single rotating vector V = V_m ∠φ whose projection onto the real axis yields v(t) = V_m cos(ωt + φ).',
      components: topPeaks,
      dominantFrequencyHz: topPeaks[0].frequencyHz,
    };
  }

  return {
    applicability: 'multi-tone-carrier',
    explanation:
      'Composite multi-frequency signal (e.g., carrier + sidebands). Each spectral component rotates at its own angular velocity ω_k; the resultant envelope is their instantaneous vector sum.',
    components: topPeaks,
    dominantFrequencyHz: topPeaks[0].frequencyHz,
  };
}
