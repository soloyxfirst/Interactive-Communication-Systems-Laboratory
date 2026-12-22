import {
  applyQuantizer,
  applyReconstructionFilter,
  applySampler,
  demodulateDigitalSignal,
  lineDecode,
  lineEncode,
  modulateDigitalSignal,
  parseBitSequence,
  pcmDecode,
  pcmEncode,
  type DigitalModScheme,
  type LineCodeScheme,
  type QuantizerMode,
  type SamplerMode,
} from '../dsp/digital';
import type { SignalData } from '../dsp/types';
import type { LabNode } from './types';

function numP(node: LabNode, key: string, fallback: number): number {
  const v = node.params[key];
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function strP(node: LabNode, key: string, fallback: string): string {
  const v = node.params[key];
  return typeof v === 'string' ? v : v !== undefined ? String(v) : fallback;
}

function boolP(node: LabNode, key: string, fallback: boolean): boolean {
  const v = node.params[key];
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return fallback;
}

export function executeDigitalLabBlock(
  node: LabNode,
  getInput: (portId: string) => SignalData | undefined,
  time: Float64Array,
  fs: number,
  sampleCount: number
): { signal?: SignalData; warning?: string } | null {
  switch (node.kind) {
    case 'binary-source': {
      const bits = parseBitSequence(strP(node, 'bitSequence', '101010110'));
      const amp = numP(node, 'amplitude', 1);
      const samples = new Float64Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        const bIdx = Math.min(bits.length - 1, Math.floor((i / sampleCount) * bits.length));
        samples[i] = bits[bIdx] * amp;
      }
      return {
        signal: {
          samples,
          time,
          fs,
          signalDomainType: 'binary',
          binaryBits: bits,
          metadata: {
            id: `${node.id}-out`,
            label: node.label,
            equation: `b_k = \\text{${bits.join('')}}`,
            units: 'V',
            domainHint: 'digital',
          },
        },
      };
    }

    case 'ideal-sampler':
    case 'natural-sampler':
    case 'flat-top-sampler':
    case 'sample-hold': {
      const inp = getInput('in');
      if (!inp) return {};
      const modeMap: Record<string, SamplerMode> = {
        'ideal-sampler': 'ideal',
        'natural-sampler': 'natural',
        'flat-top-sampler': 'flat-top',
        'sample-hold': 'sample-hold',
      };
      const mode = modeMap[node.kind];
      const targetFs = numP(node, 'sampleRateHz', 8000);
      const res = applySampler(inp.samples, time, fs, {
        mode,
        sampleRateHz: targetFs,
        dutyCycle: numP(node, 'dutyCycle', 0.3),
        phaseDeg: numP(node, 'phaseDeg', 0),
        startTimeSec: numP(node, 'startTimeSec', 0),
      });
      return {
        warning: res.isAliased
          ? `Aliasing detected: f_s (${targetFs} Hz) ≤ 2f_max (${Math.round(res.nyquistHz)} Hz)`
          : undefined,
        signal: {
          samples: res.samples,
          time,
          fs,
          referenceSamples: inp.samples,
          referenceLabel: 'Original Continuous Input',
          signalDomainType: 'sampled',
          samplingInfo: {
            sampleRateHz: res.effectiveFs,
            samplePeriodSec: res.samplePeriodSec,
            nyquistHz: res.nyquistHz,
            isAliased: res.isAliased,
            mode,
            sampledInstants: res.sampledInstants,
          },
          metadata: {
            id: `${node.id}-out`,
            label: node.label,
            equation: `x_s(t)\\;\\text{with}\\;f_s=${res.effectiveFs}\\,\\text{Hz},\\;T_s=${(res.samplePeriodSec * 1000).toFixed(2)}\\,\\text{ms}`,
            units: 'V',
            domainHint: 'baseband',
          },
        },
      };
    }

    case 'reconstruction-filter': {
      const inp = getInput('in');
      if (!inp) return {};
      const cutoff = numP(node, 'cutoffHz', 3000);
      const comp = boolP(node, 'gainCompensation', true);
      const out = applyReconstructionFilter(inp.samples, fs, cutoff, comp);
      return {
        signal: {
          samples: out,
          time,
          fs,
          referenceSamples: inp.referenceSamples,
          referenceLabel: inp.referenceLabel,
          signalDomainType: 'continuous',
          metadata: {
            id: `${node.id}-out`,
            label: node.label,
            equation: `\\hat{x}(t) = \\text{LPF}_{\\text{sinc}}\\{x_s(t), f_c=${cutoff}\\,\\text{Hz}\\}`,
            units: 'V',
            domainHint: 'baseband',
          },
        },
      };
    }

    case 'uniform-quantizer':
    case 'non-uniform-quantizer':
    case 'mid-rise-quantizer':
    case 'mid-tread-quantizer': {
      const inp = getInput('in');
      if (!inp) return {};
      const modeMap: Record<string, QuantizerMode> = {
        'uniform-quantizer': 'uniform',
        'non-uniform-quantizer': 'non-uniform',
        'mid-rise-quantizer': 'mid-rise',
        'mid-tread-quantizer': 'mid-tread',
      };
      const mode = modeMap[node.kind];
      const bits = Math.round(numP(node, 'bits', 3));
      const minAmp = numP(node, 'minAmp', -2);
      const maxAmp = numP(node, 'maxAmp', 2);
      const mu = numP(node, 'mu', 255);
      const res = applyQuantizer(inp.samples, { mode, bits, minAmp, maxAmp, mu });
      return {
        signal: {
          samples: res.quantized,
          time,
          fs,
          referenceSamples: inp.samples,
          referenceLabel: 'Unquantized Input',
          signalDomainType: 'quantized',
          quantizationInfo: {
            bits,
            levels: res.levels,
            stepSize: res.stepSize,
            sqnrDb: res.sqnrDb,
            theoreticalSqnrDb: res.theoreticalSqnrDb,
            noisePower: res.quantizationNoisePower,
            mode,
            errorSamples: res.error,
          },
          metadata: {
            id: `${node.id}-out`,
            label: node.label,
            equation: `L=2^{${bits}}=${res.levels},\\;\\Delta=${res.stepSize.toFixed(3)}\\,\\text{V},\\;\\text{SQNR}=${res.sqnrDb.toFixed(1)}\\,\\text{dB}`,
            units: 'V',
            domainHint: 'baseband',
          },
        },
      };
    }

    case 'pcm-encoder': {
      const inp = getInput('in');
      if (!inp) return {};
      const bits = Math.round(numP(node, 'bits', inp.quantizationInfo?.bits ?? 3));
      const minAmp = numP(node, 'minAmp', -2);
      const maxAmp = numP(node, 'maxAmp', 2);
      const q = applyQuantizer(inp.samples, { mode: 'uniform', bits, minAmp, maxAmp });
      const pcm = pcmEncode(q.indices, bits, sampleCount, fs);
      return {
        signal: {
          samples: pcm.waveform,
          time,
          fs,
          signalDomainType: 'binary',
          binaryBits: pcm.bits,
          bitRateBps: pcm.bitRateBps,
          quantizationInfo: inp.quantizationInfo,
          metadata: {
            id: `${node.id}-out`,
            label: node.label,
            equation: `\\text{PCM}_{${bits}\\text{-bit}},\\;${pcm.bits.length}\\,\\text{bits}`,
            units: 'V',
            domainHint: 'digital',
          },
        },
      };
    }

    case 'pcm-decoder': {
      const inp = getInput('in');
      if (!inp) return {};
      const bitsPerSample = Math.round(numP(node, 'bits', 3));
      const minAmp = numP(node, 'minAmp', -2);
      const maxAmp = numP(node, 'maxAmp', 2);
      const bits = inp.recoveredBits ?? inp.binaryBits ?? [1, 0, 1, 0, 1, 1, 0, 0, 1];
      const out = pcmDecode(bits, bitsPerSample, minAmp, maxAmp, sampleCount);
      return {
        signal: {
          samples: out,
          time,
          fs,
          signalDomainType: 'quantized',
          binaryBits: bits,
          metadata: {
            id: `${node.id}-out`,
            label: node.label,
            equation: `\\hat{x}_q(t)\\;(${bitsPerSample}\\text{-bit PCM decoded})`,
            units: 'V',
            domainHint: 'baseband',
          },
        },
      };
    }

    case 'line-encoder': {
      const inp = getInput('in');
      if (!inp) return {};
      const scheme = strP(node, 'scheme', 'Manchester') as LineCodeScheme;
      const amp = numP(node, 'amplitude', 1);
      const bits = inp.binaryBits ?? parseBitSequence('10110010');
      const res = lineEncode(bits, scheme, sampleCount, amp);
      return {
        signal: {
          samples: res.waveform,
          time,
          fs,
          signalDomainType: 'digital-waveform',
          binaryBits: res.bits,
          lineCodeScheme: scheme,
          metadata: {
            id: `${node.id}-out`,
            label: `${node.label} (${scheme})`,
            equation: `\\text{${scheme}}\\;(DC=${res.dcComponent.toFixed(2)}\\,\\text{V})`,
            units: 'V',
            domainHint: 'digital',
          },
        },
      };
    }

    case 'line-decoder': {
      const inp = getInput('in');
      if (!inp) return {};
      const scheme = strP(node, 'scheme', inp.lineCodeScheme ?? 'Manchester') as LineCodeScheme;
      const numBits = inp.binaryBits?.length ?? 8;
      const decoded = lineDecode(inp.samples, scheme, numBits);
      const wave = new Float64Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        wave[i] = decoded[Math.min(decoded.length - 1, Math.floor((i / sampleCount) * decoded.length))];
      }
      return {
        signal: {
          samples: wave,
          time,
          fs,
          signalDomainType: 'binary',
          binaryBits: decoded,
          recoveredBits: decoded,
          metadata: {
            id: `${node.id}-out`,
            label: `${node.label} (${scheme})`,
            equation: `\\hat{b}_k = \\text{${decoded.join('').slice(0, 18)}}`,
            units: 'V',
            domainHint: 'digital',
          },
        },
      };
    }

    case 'ask-mod':
    case 'fsk-mod':
    case 'bpsk-mod':
    case 'dpsk-mod':
    case 'qpsk-mod':
    case 'qam-mod': {
      const inp = getInput('in');
      const schemeMap: Record<string, DigitalModScheme> = {
        'ask-mod': 'ASK',
        'fsk-mod': 'FSK',
        'bpsk-mod': 'BPSK',
        'dpsk-mod': 'DPSK',
        'qpsk-mod': 'QPSK',
        'qam-mod': 'QAM',
      };
      const scheme = schemeMap[node.kind];
      const bits = inp?.binaryBits?.length
        ? inp.binaryBits.slice(0, 64)
        : parseBitSequence(strP(node, 'bitSequence', '101010110'));
      const ac = numP(node, 'carrierAmplitude', 2);
      const fc = numP(node, 'carrierFrequency', 8000);
      const qamOrder = Number(strP(node, 'qamOrder', '16')) as 4 | 16 | 64;
      const res = modulateDigitalSignal({
        scheme,
        bits,
        fs,
        sampleCount,
        carrierAmplitude: ac,
        carrierFrequency: fc,
        carrierPhaseDeg: numP(node, 'phaseDeg', 0),
        fskSpaceFreq: numP(node, 'fskSpaceFreq', 4000),
        fskMarkFreq: numP(node, 'fskMarkFreq', 10000),
        qamOrder,
      });
      return {
        signal: {
          samples: res.modulated,
          time,
          fs,
          signalDomainType: scheme === 'QPSK' || scheme === 'QAM' ? 'complex' : 'passband',
          binaryBits: res.bits,
          iqConstellation: res.idealSymbols.map((sym) => ({
            i: sym.i,
            q: sym.q,
            idealI: sym.i,
            idealQ: sym.q,
            symbol: sym.symbol,
          })),
          symbolRateBaud: res.symbolRateBaud,
          bitRateBps: res.bitRateBps,
          metadata: {
            id: `${node.id}-out`,
            label: `${scheme}${scheme === 'QAM' ? `-${qamOrder}` : ''} Modulated`,
            equation:
              scheme === 'FSK'
                ? `\\Phi_{\\text{BFSK}} = m_0(t)\\cos(2\\pi ${numP(node, 'fskSpaceFreq', 4000)}t) + m_1(t)\\cos(2\\pi ${numP(node, 'fskMarkFreq', 10000)}t)`
                : `s_{\\text{${scheme}}}(t),\\;f_c=${fc}\\,\\text{Hz},\\;A_c=${ac}\\,\\text{V}`,
            units: 'V',
            domainHint: 'passband',
            carrierFreqHz: fc,
          },
        },
      };
    }

    case 'ask-demod':
    case 'fsk-demod':
    case 'bpsk-demod':
    case 'dpsk-demod':
    case 'qpsk-demod':
    case 'qam-demod': {
      const inp = getInput('in');
      if (!inp) return {};
      const schemeMap: Record<string, DigitalModScheme> = {
        'ask-demod': 'ASK',
        'fsk-demod': 'FSK',
        'bpsk-demod': 'BPSK',
        'dpsk-demod': 'DPSK',
        'qpsk-demod': 'QPSK',
        'qam-demod': 'QAM',
      };
      const scheme = schemeMap[node.kind];
      const numBits = inp.binaryBits?.length
        ? inp.binaryBits.length
        : Math.max(2, Math.round(numP(node, 'numBits', scheme === 'QAM' ? 16 : 8)));
      const fc = numP(node, 'carrierFrequency', inp.metadata.carrierFreqHz ?? 8000);
      const qamOrder = Number(strP(node, 'qamOrder', '16')) as 4 | 16 | 64;
      const coherent = strP(node, 'mode', 'coherent') === 'coherent';
      // True receiver demodulation directly on incoming received waveform r(t) = inp.samples.
      // inp.binaryBits (if present from upstream metadata) is passed strictly for optional BER/SER readout.
      const demod = demodulateDigitalSignal(inp.samples, {
        scheme,
        fs,
        numBits,
        carrierFrequency: fc,
        carrierAmplitude: numP(node, 'carrierAmplitude', 2),
        carrierPhaseDeg: numP(node, 'phaseDeg', 0),
        fskSpaceFreq: numP(node, 'fskSpaceFreq', 4000),
        fskMarkFreq: numP(node, 'fskMarkFreq', 10000),
        qamOrder,
        coherent,
        askThreshold: numP(node, 'threshold', 1.0),
        referenceBits: inp.binaryBits,
      });
      const hasRef = Boolean(inp.binaryBits && inp.binaryBits.length > 0);
      return {
        signal: {
          samples: demod.recoveredWaveform,
          time,
          fs,
          signalDomainType: 'binary',
          binaryBits: demod.recoveredBits,
          recoveredBits: demod.recoveredBits,
          iqConstellation: demod.constellation,
          eyeTraces: demod.eyeTraces,
          ber: hasRef ? demod.ber : undefined,
          ser: hasRef ? demod.ser : undefined,
          metadata: {
            id: `${node.id}-out`,
            label: `${scheme} Recovered Bits`,
            equation: hasRef
              ? `\\hat{b}_k=${demod.recoveredBits.join('').slice(0, 12)},\\;\\text{BER}=${(demod.ber * 100).toFixed(2)}\\%,\\;\\text{SER}=${(demod.ser * 100).toFixed(2)}\\%`
              : `\\hat{b}_k=${demod.recoveredBits.join('').slice(0, 16)}`,
            units: 'V',
            domainHint: 'digital',
          },
        },
      };
    }

    default:
      return null;
  }
}
