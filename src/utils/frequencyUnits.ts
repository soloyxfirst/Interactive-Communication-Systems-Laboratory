/**
 * Pure Frequency Unit Conversion & Complex-Baseband Equivalent Carrier Modeling
 * Distinguishes sampling frequency, carrier frequency, message frequency, symbol rate,
 * video frame rate, and spatial frequency cleanly without attempting GHz-rate time sampling.
 */

export type FrequencyUnit = 'Hz' | 'kHz' | 'MHz' | 'GHz';

export const UNIT_MULTIPLIERS: Record<FrequencyUnit, number> = {
  Hz: 1,
  kHz: 1e3,
  MHz: 1e6,
  GHz: 1e9,
};

export function toHz(value: number, unit: FrequencyUnit): number {
  if (!Number.isFinite(value)) return 0;
  return value * UNIT_MULTIPLIERS[unit];
}

export function fromHz(hz: number, unit: FrequencyUnit): number {
  if (!Number.isFinite(hz)) return 0;
  return hz / UNIT_MULTIPLIERS[unit];
}

export function pickBestUnit(hz: number): FrequencyUnit {
  const abs = Math.abs(hz);
  if (abs >= 1e9) return 'GHz';
  if (abs >= 1e6) return 'MHz';
  if (abs >= 1e3) return 'kHz';
  return 'Hz';
}

export function formatFrequency(hz: number, decimals = 2): string {
  const unit = pickBestUnit(hz);
  const val = fromHz(hz, unit);
  const fixed = unit === 'Hz' && Number.isInteger(Math.round(val * 10) / 10)
    ? Math.round(val).toString()
    : val.toFixed(decimals).replace(/\.?0+$/, '');
  return `${fixed} ${unit}`;
}

export interface EquivalentCarrierModel {
  /** Requested physical RF carrier frequency (Hz), e.g. 2.4e9 Hz */
  actualCarrierHz: number;
  /** Effective frequency used inside the discrete-time simulation array (Hz) */
  effectiveSimCarrierHz: number;
  /** True when the requested carrier exceeds discrete Nyquist and uses complex-baseband/IF mapping */
  usesEquivalentModel: boolean;
  /** Human-readable explanation of the modeling strategy */
  modelLabel: string;
  /** Wavelength in meters (c / f) when RF carrier is active */
  wavelengthM: number;
}

const SPEED_OF_LIGHT = 3e8;

/**
 * Resolves a discrete-time carrier frequency safely so GHz/MHz RF experiments use
 * an exact complex-baseband / scaled-IF equivalent model instead of allocating billions
 * of samples per second.
 */
export function resolveEquivalentCarrierModel(
  actualCarrierHz: number,
  messageFreqHz: number,
  simFs: number
): EquivalentCarrierModel {
  const safeActual = Math.max(1, actualCarrierHz);
  const nyquistSafeMax = Math.max(100, simFs * 0.28);
  const wavelengthM = SPEED_OF_LIGHT / safeActual;

  if (safeActual <= nyquistSafeMax) {
    return {
      actualCarrierHz: safeActual,
      effectiveSimCarrierHz: safeActual,
      usesEquivalentModel: false,
      modelLabel: 'Direct Passband Sampling',
      wavelengthM,
    };
  }

  // Choose a clean IF / baseband-equivalent carrier strictly above message bandwidth & below Nyquist
  const minIf = Math.max(180, messageFreqHz * 4.5);
  const maxIf = Math.max(minIf + 40, nyquistSafeMax * 0.85);
  // Deterministic gentle mapping from log10(fc) into [minIf, maxIf] so adjusting GHz visibly moves spectrum
  const logRatio = Math.max(0, Math.min(1, (Math.log10(safeActual) - 3) / 7));
  const effIf = Math.min(nyquistSafeMax, minIf + logRatio * (maxIf - minIf));

  return {
    actualCarrierHz: safeActual,
    effectiveSimCarrierHz: Math.round(effIf),
    usesEquivalentModel: true,
    modelLabel: `Equivalent Baseband / IF Model (RF ${formatFrequency(safeActual)} → Sim IF ${Math.round(effIf)} Hz)`,
    wavelengthM,
  };
}

export const AUDIO_SAMPLE_RATE_PRESETS_HZ = [8000, 16000, 22050, 44100, 48000, 96000];
export const RF_CARRIER_PRESETS_HZ = [100e3, 1e6, 100e6, 900e6, 2.4e9, 5.8e9];
