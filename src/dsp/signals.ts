import { fftInPlace, ifftInPlace, nextPowerOfTwo } from './fft';
import type { MessageWaveformType, SignalData, SimulationParams } from './types';

export function generateTimeVector(sampleCount: number, fs: number): Float64Array {
  const time = new Float64Array(sampleCount);
  for (let n = 0; n < sampleCount; n++) {
    time[n] = n / fs;
  }
  return time;
}

export function generateMessageSignal(params: SimulationParams): SignalData {
  const {
    waveform,
    messageAmplitude: am,
    messageFrequency: fm,
    messagePhaseDeg: phaseDeg,
    multitoneTones,
    pulseDutyCycle,
    fs,
    sampleCount,
    customAudioSamples,
    customVideoSamples,
  } = params;

  const time = generateTimeVector(sampleCount, fs);
  const samples = new Float64Array(sampleCount);
  const phaseRad = (phaseDeg * Math.PI) / 180;
  const duration = sampleCount / fs;

  const [t1, t2, t3] = multitoneTones;
  const p1 = (t1.phaseDeg * Math.PI) / 180;
  const p2 = (t2.phaseDeg * Math.PI) / 180;
  const p3 = (t3.phaseDeg * Math.PI) / 180;

  let equation = `m(t) = ${am.toFixed(2)} cos(2π·${fm.toFixed(1)}t${phaseDeg !== 0 ? ` + ${phaseDeg}°` : ''})`;
  let bw = fm;
  let effectiveFreq = fm;

  for (let n = 0; n < sampleCount; n++) {
    const t = time[n];
    const phase = 2 * Math.PI * fm * t + phaseRad;
    const cyc = ((fm * t + phaseDeg / 360) % 1 + 1) % 1;

    switch (waveform as MessageWaveformType) {
      case 'sine':
        samples[n] = am * Math.cos(phase);
        break;
      case 'triangle':
        // Zero-mean triangle wave aligned with cosine peak at phase = 0
        samples[n] = am * (1 - 4 * Math.abs(cyc - 0.5));
        break;
      case 'square':
        samples[n] = Math.cos(phase) >= 0 ? am : -am;
        break;
      case 'pulse':
        samples[n] = cyc < pulseDutyCycle ? am : 0;
        break;
      case 'multitone':
        samples[n] =
          t1.amplitude * Math.cos(2 * Math.PI * t1.frequency * t + p1) +
          t2.amplitude * Math.cos(2 * Math.PI * t2.frequency * t + p2) +
          t3.amplitude * Math.cos(2 * Math.PI * t3.frequency * t + p3);
        break;
      case 'chirp': {
        const fStart = Math.max(2, fm * 0.4);
        const fEnd = Math.min(fs * 0.15, fm * 4.0);
        const k = (fEnd - fStart) / duration;
        samples[n] = am * Math.cos(2 * Math.PI * (fStart * t + 0.5 * k * t * t) + phaseRad);
        break;
      }
      case 'audio-voice': {
        if (customAudioSamples && customAudioSamples.length > 0) {
          samples[n] = am * customAudioSamples[n % customAudioSamples.length];
        } else {
          // Synthetic vowel-like formant envelope speech signal
          const env = 0.55 + 0.45 * Math.sin(2 * Math.PI * 3.2 * t);
          samples[n] =
            am *
            env *
            (0.6 * Math.cos(phase) +
              0.28 * Math.cos(2.2 * phase + 0.5) +
              0.12 * Math.cos(3.7 * phase + 1.1));
        }
        break;
      }
      case 'video-scan': {
        if (customVideoSamples && customVideoSamples.length > 0) {
          samples[n] = am * customVideoSamples[n % customVideoSamples.length];
        } else {
          // Synthetic horizontal NTSC-like scanline + sync pulse + luminance ramp
          const lineCycle = ((fm * t) % 1 + 1) % 1;
          if (lineCycle < 0.08) {
            samples[n] = -am; // horizontal sync pulse
          } else if (lineCycle < 0.16) {
            samples[n] = -0.3 * am; // back porch
          } else {
            const active = (lineCycle - 0.16) / 0.84;
            samples[n] = am * (0.2 + 0.7 * Math.sin(Math.PI * active) * Math.cos(4 * Math.PI * active));
          }
        }
        break;
      }
    }
  }

  if (waveform === 'triangle') {
    equation = `m(t) = ${am.toFixed(2)} · tri(2π·${fm.toFixed(1)}t)`;
    bw = fm * 5;
  } else if (waveform === 'square') {
    equation = `m(t) = ${am.toFixed(2)} · sgn(cos(2π·${fm.toFixed(1)}t))`;
    bw = fm * 7;
  } else if (waveform === 'pulse') {
    equation = `m(t) = ${am.toFixed(2)} · rect(t / T, D=${(pulseDutyCycle * 100).toFixed(0)}%)`;
    bw = fm / Math.max(0.1, pulseDutyCycle);
  } else if (waveform === 'multitone') {
    equation = `m(t) = ${t1.amplitude.toFixed(2)}cos(2π·${t1.frequency}t) + ${t2.amplitude.toFixed(2)}cos(2π·${t2.frequency}t) + ${t3.amplitude.toFixed(2)}cos(2π·${t3.frequency}t)`;
    const maxToneFreq = Math.max(
      t1.amplitude > 0 ? t1.frequency : 0,
      t2.amplitude > 0 ? t2.frequency : 0,
      t3.amplitude > 0 ? t3.frequency : 0,
      1
    );
    bw = maxToneFreq;
    effectiveFreq = maxToneFreq;
  } else if (waveform === 'chirp') {
    equation = `m(t) = ${am.toFixed(2)} cos(2π(f_0 t + ½kt²))`;
    bw = fm * 4;
  } else if (waveform === 'audio-voice') {
    equation = params.customAudioLabel
      ? `m(t) = ${am.toFixed(2)} · audio[${params.customAudioLabel}]`
      : `m(t) = ${am.toFixed(2)} · formant_synth(t, f_0=${fm.toFixed(1)} Hz)`;
    bw = fm * 4;
  } else if (waveform === 'video-scan') {
    equation = params.customVideoLabel
      ? `m(t) = ${am.toFixed(2)} · video_luma[${params.customVideoLabel}]`
      : `m(t) = ${am.toFixed(2)} · scanline_luma_sync(t, f_H=${fm.toFixed(1)} Hz)`;
    bw = fm * 6;
  }

  return {
    samples,
    time,
    fs,
    metadata: {
      id: 'm_raw',
      label: 'Raw Information Signal m(t)',
      equation,
      units: 'V',
      domainHint: 'baseband',
      messageFreqHz: effectiveFreq,
      bandwidthHz: bw,
    },
  };
}

/**
 * Discrete Hilbert transform via FFT analytic signal multiplier.
 * Returns quadrature component H{x(t)}.
 */
export function hilbertTransform(input: Float64Array): Float64Array {
  const n = input.length;
  const nfft = nextPowerOfTwo(n);
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);

  for (let i = 0; i < n; i++) re[i] = input[i];
  fftInPlace(re, im);

  // Multiply positive frequencies by 2, negative frequencies by 0 (analytic signal)
  for (let k = 1; k < nfft / 2; k++) {
    re[k] *= 2;
    im[k] *= 2;
  }
  for (let k = nfft / 2 + 1; k < nfft; k++) {
    re[k] = 0;
    im[k] = 0;
  }

  ifftInPlace(re, im);

  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = im[i];
  }
  return out;
}

/**
 * Simple 1-pole IIR Low-Pass Filter (bilinear/exponential RC smoothing)
 * applied forward-only or zero-phase for clean baseband reconstruction.
 */
export function applyLowPassFilter(
  input: Float64Array,
  fs: number,
  cutoffHz: number,
  zeroPhase = true
): Float64Array {
  const n = input.length;
  const fc = Math.max(1, Math.min(fs * 0.45, cutoffHz));
  const dt = 1 / fs;
  const rc = 1 / (2 * Math.PI * fc);
  const alpha = dt / (rc + dt);

  const forward = new Float64Array(n);
  let y = input[0] ?? 0;
  for (let i = 0; i < n; i++) {
    y = y + alpha * (input[i] - y);
    forward[i] = y;
  }

  if (!zeroPhase) return forward;

  const backward = new Float64Array(n);
  y = forward[n - 1] ?? 0;
  for (let i = n - 1; i >= 0; i--) {
    y = y + alpha * (forward[i] - y);
    backward[i] = y;
  }
  return backward;
}

/**
 * Simple Band-Pass Filter in frequency domain for crisp selectivity around fc ± halfBw.
 */
export function applyBandPassFilter(
  input: Float64Array,
  fs: number,
  centerFreqHz: number,
  halfBandwidthHz: number
): Float64Array {
  const n = input.length;
  const nfft = nextPowerOfTwo(n);
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  for (let i = 0; i < n; i++) re[i] = input[i];

  fftInPlace(re, im);

  const low = Math.max(0, centerFreqHz - halfBandwidthHz);
  const high = Math.min(fs / 2, centerFreqHz + halfBandwidthHz);
  const transition = Math.max(5, halfBandwidthHz * 0.15);

  for (let k = 0; k < nfft; k++) {
    const binFreq = k <= nfft / 2 ? (k * fs) / nfft : ((nfft - k) * fs) / nfft;
    let gain = 0;
    if (binFreq >= low && binFreq <= high) {
      gain = 1;
    } else if (binFreq >= low - transition && binFreq < low) {
      gain = 0.5 * (1 + Math.cos((Math.PI * (low - binFreq)) / transition));
    } else if (binFreq > high && binFreq <= high + transition) {
      gain = 0.5 * (1 + Math.cos((Math.PI * (binFreq - high)) / transition));
    }
    re[k] *= gain;
    im[k] *= gain;
  }

  ifftInPlace(re, im);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = re[i];
  return out;
}

export function applyPreEmphasis(input: Float64Array, fs: number, f1Hz = 40): Float64Array {
  // First-order differentiator boost above f1Hz: H(w) = 1 + j(w/w1)
  const n = input.length;
  const out = new Float64Array(n);
  const w1 = 2 * Math.PI * Math.max(5, f1Hz);
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? input[i - 1] : input[i];
    const deriv = (input[i] - prev) * fs;
    out[i] = input[i] + deriv / w1;
  }
  return out;
}

export function applyDeEmphasis(input: Float64Array, fs: number, f1Hz = 40): Float64Array {
  return applyLowPassFilter(input, fs, Math.max(5, f1Hz), false);
}

export function removeDcOffset(input: Float64Array): Float64Array {
  let sum = 0;
  for (let i = 0; i < input.length; i++) sum += input[i];
  const mean = sum / Math.max(1, input.length);
  const out = new Float64Array(input.length);
  for (let i = 0; i < input.length; i++) out[i] = input[i] - mean;
  return out;
}
