import { computeSpectrum, fftInPlace, ifftInPlace, nextPowerOfTwo } from '../dsp/fft';
import {
  applyPropagationModelToSignal,
  type IonosphericCondition,
  type IonosphericTimeOfDay,
  type PropagationChannelModel,
} from '../dsp/propagation';
import {
  applyBandPassFilter,
  generateTimeVector,
  hilbertTransform,
  removeDcOffset,
} from '../dsp/signals';
import type { SignalData } from '../dsp/types';
import { LAB_BLOCK_CATALOG } from './catalog';
import { executeDigitalLabBlock } from './digitalExecutor';
import { compileSignalExpression } from './mathParser';
import type {
  LabComputedWire,
  LabDiagnostic,
  LabNode,
  LabNodeResult,
  LabSimulationResult,
  LabWire,
  PortSignalRole,
  SignalSummaryStats,
} from './types';

export const DEFAULT_LAB_FS = 100000;
export const DEFAULT_LAB_SAMPLES = 2048;

function mulberry32(seed: number): () => number {
  let a = (Math.floor(seed) || 1) >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianNoise(length: number, sigma: number, seed: number): Float64Array {
  const rand = mulberry32(seed);
  const out = new Float64Array(length);
  for (let i = 0; i < length; i += 2) {
    const u1 = Math.max(1e-9, rand());
    const u2 = rand();
    const mag = sigma * Math.sqrt(-2 * Math.log(u1));
    out[i] = mag * Math.cos(2 * Math.PI * u2);
    if (i + 1 < length) {
      out[i + 1] = mag * Math.sin(2 * Math.PI * u2);
    }
  }
  return out;
}

export function applySmoothLowPass(input: Float64Array, fs: number, cutoffHz: number): Float64Array {
  const n = input.length;
  const nfft = nextPowerOfTwo(n);
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  for (let i = 0; i < n; i++) re[i] = input[i];

  fftInPlace(re, im);

  const fc = Math.max(20, Math.min(fs * 0.45, cutoffHz));
  const transition = Math.max(50, fc * 0.25);

  for (let k = 0; k < nfft; k++) {
    const f = k <= nfft / 2 ? (k * fs) / nfft : ((nfft - k) * fs) / nfft;
    let gain = 1;
    if (f > fc + transition) {
      gain = 0;
    } else if (f > fc) {
      gain = 0.5 * (1 + Math.cos((Math.PI * (f - fc)) / transition));
    }
    re[k] *= gain;
    im[k] *= gain;
  }

  ifftInPlace(re, im);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = re[i];
  return out;
}

export function applySmoothHighPass(input: Float64Array, fs: number, cutoffHz: number): Float64Array {
  const n = input.length;
  const nfft = nextPowerOfTwo(n);
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  for (let i = 0; i < n; i++) re[i] = input[i];

  fftInPlace(re, im);

  const fc = Math.max(20, Math.min(fs * 0.45, cutoffHz));
  const transition = Math.max(50, fc * 0.25);

  for (let k = 0; k < nfft; k++) {
    const f = k <= nfft / 2 ? (k * fs) / nfft : ((nfft - k) * fs) / nfft;
    let gain = 1;
    if (f < fc - transition) {
      gain = 0;
    } else if (f < fc) {
      gain = 0.5 * (1 - Math.cos((Math.PI * (f - (fc - transition))) / transition));
    }
    re[k] *= gain;
    im[k] *= gain;
  }

  ifftInPlace(re, im);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = re[i];
  return out;
}

export function computeSignalStats(signal: SignalData): SignalSummaryStats {
  const { samples, time, fs, metadata } = signal;
  const n = samples.length;
  if (n === 0) {
    return {
      peakV: 0,
      minV: 0,
      maxV: 0,
      peakToPeakV: 0,
      rmsV: 0,
      dcOffsetV: 0,
      dominantFreqHz: 0,
      dominantPhaseDeg: 0,
      occupiedBandwidthHz: 0,
      totalPowerW: 0,
      signalTypeLabel: metadata.label,
      fs,
      sampleCount: 0,
    };
  }

  let minV = Infinity;
  let maxV = -Infinity;
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const v = samples[i];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    sum += v;
    sumSq += v * v;
  }

  const dcOffsetV = sum / n;
  const rmsV = Math.sqrt(sumSq / n);
  const peakV = Math.max(Math.abs(minV), Math.abs(maxV));
  const peakToPeakV = maxV - minV;
  const totalPowerW = sumSq / n;

  // Compute AC spectrum for dominant frequency and phase
  const acSamples = new Float64Array(n);
  let acEnergy = 0;
  for (let i = 0; i < n; i++) {
    const v = samples[i] - dcOffsetV;
    acSamples[i] = v;
    acEnergy += v * v;
  }
  const acRms = Math.sqrt(acEnergy / n);

  let dominantFreqHz = 0;
  let dominantPhaseDeg = 0;
  let occupiedBandwidthHz = 0;

  if (acRms > 1e-6) {
    const acSignal: SignalData = { ...signal, samples: acSamples };
    const nfft = nextPowerOfTwo(Math.min(2048, n));
    const spec = computeSpectrum(acSignal, nfft, 'hann');
    occupiedBandwidthHz = spec.occupiedBandwidthHz;

    // Locate peak bin and apply parabolic interpolation for exact Hz readout
    let peakIdx = 1;
    let peakMag = -1;
    for (let k = 1; k < spec.magnitudesLinear.length; k++) {
      if (spec.magnitudesLinear[k] > peakMag) {
        peakMag = spec.magnitudesLinear[k];
        peakIdx = k;
      }
    }

    if (peakIdx > 0 && peakIdx < spec.magnitudesLinear.length - 1) {
      const y1 = spec.magnitudesLinear[peakIdx - 1];
      const y2 = spec.magnitudesLinear[peakIdx];
      const y3 = spec.magnitudesLinear[peakIdx + 1];
      const denom = y1 - 2 * y2 + y3;
      const delta = Math.abs(denom) > 1e-12 ? (0.5 * (y1 - y3)) / denom : 0;
      const clampedDelta = Math.max(-0.5, Math.min(0.5, delta));
      dominantFreqHz = ((peakIdx + clampedDelta) * fs) / nfft;
    } else {
      dominantFreqHz = spec.peakFreqHz;
    }

    // DFT phase relative to cosine at dominantFreqHz
    if (dominantFreqHz > 0) {
      let cSum = 0;
      let sSum = 0;
      const w = 2 * Math.PI * dominantFreqHz;
      for (let i = 0; i < n; i++) {
        const phi = w * time[i];
        cSum += acSamples[i] * Math.cos(phi);
        sSum += acSamples[i] * Math.sin(phi);
      }
      dominantPhaseDeg = (Math.atan2(-sSum, cSum) * 180) / Math.PI;
    }
  }

  let signalTypeLabel = 'Baseband';
  if (metadata.domainHint === 'passband') signalTypeLabel = 'Modulated RF/IF';
  else if (metadata.domainHint === 'noise') signalTypeLabel = 'Noise';
  else if (acRms <= 1e-6) signalTypeLabel = 'DC Constant';

  return {
    peakV,
    minV,
    maxV,
    peakToPeakV,
    rmsV,
    dcOffsetV,
    dominantFreqHz,
    dominantPhaseDeg,
    occupiedBandwidthHz,
    totalPowerW,
    signalTypeLabel,
    fs,
    sampleCount: n,
  };
}

export interface WireValidationResult {
  valid: boolean;
  reason?: string;
  replacesWireId?: string;
}

function wouldCreateCycle(
  nodes: LabNode[],
  wires: LabWire[],
  fromNodeId: string,
  toNodeId: string,
  ignoreWireId?: string
): boolean {
  if (fromNodeId === toNodeId) return true;
  const adj = new Map<string, string[]>();
  for (const node of nodes) adj.set(node.id, []);
  for (const w of wires) {
    if (w.id === ignoreWireId) continue;
    adj.get(w.fromNodeId)?.push(w.toNodeId);
  }
  // Check if fromNodeId is reachable from toNodeId
  const visited = new Set<string>();
  const queue = [toNodeId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === fromNodeId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of adj.get(cur) ?? []) {
      if (!visited.has(next)) queue.push(next);
    }
  }
  return false;
}

export function validateWireConnection(
  nodes: LabNode[],
  wires: LabWire[],
  candidate: Omit<LabWire, 'id'>
): WireValidationResult {
  if (candidate.fromNodeId === candidate.toNodeId) {
    return { valid: false, reason: 'Cannot connect a block directly to itself.' };
  }

  const fromNode = nodes.find((n) => n.id === candidate.fromNodeId);
  const toNode = nodes.find((n) => n.id === candidate.toNodeId);
  if (!fromNode || !toNode) {
    return { valid: false, reason: 'Source or target block no longer exists.' };
  }

  const fromDef = LAB_BLOCK_CATALOG[fromNode.kind];
  const toDef = LAB_BLOCK_CATALOG[toNode.kind];
  const fromPort = fromDef.outputs.find((p) => p.id === candidate.fromPortId);
  const toPort = toDef.inputs.find((p) => p.id === candidate.toPortId);

  if (!fromPort || !toPort) {
    return { valid: false, reason: 'Invalid port direction: connect an output port to an input port.' };
  }

  const emittedRole: PortSignalRole = fromPort.emitsRole ?? 'any';
  const acceptedRoles = toPort.acceptsRoles ?? ['any'];
  const noiseIntoCarrier =
    emittedRole === 'noise' &&
    acceptedRoles.includes('carrier') &&
    !acceptedRoles.includes('noise');
  if (
    noiseIntoCarrier ||
    (emittedRole !== 'any' &&
      !acceptedRoles.includes('any') &&
      !acceptedRoles.includes(emittedRole))
  ) {
    return {
      valid: false,
      reason: `Incompatible signal type: "${fromDef.shortName}" outputs ${emittedRole}, which "${toDef.shortName}.${toPort.label}" cannot accept.`,
    };
  }

  const existing = wires.find(
    (w) => w.toNodeId === candidate.toNodeId && w.toPortId === candidate.toPortId
  );

  if (wouldCreateCycle(nodes, wires, candidate.fromNodeId, candidate.toNodeId, existing?.id)) {
    return {
      valid: false,
      reason: 'Feedback loop detected: cycle connections are blocked in feed-forward mode.',
    };
  }

  return {
    valid: true,
    replacesWireId: existing?.id,
  };
}

function getNumParam(node: LabNode, key: string, fallback: number): number {
  const v = node.params[key];
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function getStrParam(node: LabNode, key: string, fallback: string): string {
  const v = node.params[key];
  return typeof v === 'string' ? v : v !== undefined ? String(v) : fallback;
}

function getBoolParam(node: LabNode, key: string, fallback: boolean): boolean {
  const v = node.params[key];
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return fallback;
}

function makeSignal(
  id: string,
  label: string,
  equation: string,
  samples: Float64Array,
  time: Float64Array,
  fs: number,
  domainHint: SignalData['metadata']['domainHint'],
  extra?: Partial<SignalData['metadata']>
): SignalData {
  return {
    samples,
    time,
    fs,
    metadata: {
      id,
      label,
      equation,
      units: 'V',
      domainHint,
      ...extra,
    },
  };
}

export function simulateLabGraph(
  nodes: LabNode[],
  wires: LabWire[],
  options?: { fs?: number; sampleCount?: number; phaseShiftSec?: number }
): LabSimulationResult {
  const diagnostics: LabDiagnostic[] = [];
  const sampleCount = options?.sampleCount ?? DEFAULT_LAB_SAMPLES;
  const phaseShiftSec = options?.phaseShiftSec ?? 0;

  // Determine global sampling rate from options or source blocks
  let fs = options?.fs ?? 0;
  const sourceFsValues = new Set<number>();
  for (const node of nodes) {
    if (node.params.fs !== undefined) {
      const nFs = Number(node.params.fs);
      if (Number.isFinite(nFs) && nFs >= 4000) {
        sourceFsValues.add(nFs);
        if (!fs) fs = nFs;
      }
    }
  }
  if (!fs) fs = DEFAULT_LAB_FS;
  if (sourceFsValues.size > 1) {
    diagnostics.push({
      severity: 'warning',
      message: `Multiple source sampling rates detected; using ${Math.round(fs / 1000)} kHz for graph consistency.`,
    });
  }

  const time = generateTimeVector(sampleCount, fs);

  // Build graph adjacency and topological sort (Kahn's algorithm)
  const nodeMap = new Map<string, LabNode>(nodes.map((n) => [n.id, n]));
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, LabWire[]>();
  const incoming = new Map<string, LabWire[]>();

  for (const node of nodes) {
    inDegree.set(node.id, 0);
    outgoing.set(node.id, []);
    incoming.set(node.id, []);
  }

  for (const wire of wires) {
    if (!nodeMap.has(wire.fromNodeId) || !nodeMap.has(wire.toNodeId)) continue;
    outgoing.get(wire.fromNodeId)!.push(wire);
    incoming.get(wire.toNodeId)!.push(wire);
    inDegree.set(wire.toNodeId, (inDegree.get(wire.toNodeId) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const node of nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) queue.push(node.id);
  }

  const executionOrder: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    executionOrder.push(id);
    for (const wire of outgoing.get(id) ?? []) {
      const nextDeg = (inDegree.get(wire.toNodeId) ?? 1) - 1;
      inDegree.set(wire.toNodeId, nextDeg);
      if (nextDeg === 0) queue.push(wire.toNodeId);
    }
  }

  const cycleNodes = nodes.filter((n) => !executionOrder.includes(n.id));
  if (cycleNodes.length > 0) {
    diagnostics.push({
      severity: 'error',
      nodeId: cycleNodes[0].id,
      message: `Cycle detected involving ${cycleNodes.map((n) => n.label).join(', ')}.`,
    });
  }

  const nodeResults: Record<string, LabNodeResult> = {};
  const wireSignals: Record<string, LabComputedWire> = {};

  const getPortInput = (nodeId: string, portId: string): SignalData | undefined => {
    const wire = (incoming.get(nodeId) ?? []).find((w) => w.toPortId === portId);
    if (!wire) return undefined;
    return nodeResults[wire.fromNodeId]?.outputs[wire.fromPortId];
  };

  for (const nodeId of executionOrder) {
    const node = nodeMap.get(nodeId)!;
    const def = LAB_BLOCK_CATALOG[node.kind];
    const outputs: Record<string, SignalData> = {};
    const stats: Record<string, SignalSummaryStats> = {};
    let primarySignal: SignalData | undefined;
    let error: string | undefined;
    let warning: string | undefined;

    // Check required inputs
    const missingReq = def.inputs.filter((p) => p.required && !getPortInput(node.id, p.id));
    if (missingReq.length > 0) {
      error = `Missing input: ${missingReq.map((p) => p.label).join(', ')}`;
      diagnostics.push({
        severity: 'warning',
        nodeId: node.id,
        message: `${node.label}: connect ${missingReq.map((p) => `"${p.label}"`).join(', ')}.`,
      });
    } else {
      const samples = new Float64Array(sampleCount);

      switch (node.kind) {
        case 'sine': {
          const amp = getNumParam(node, 'amplitude', 1);
          const freq = getNumParam(node, 'frequency', 1000);
          const phaseRad = (getNumParam(node, 'phaseDeg', 0) * Math.PI) / 180;
          const dc = getNumParam(node, 'dcOffset', 0);
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = amp * Math.sin(2 * Math.PI * freq * (time[i] + phaseShiftSec) + phaseRad) + dc;
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `x(t) = ${amp.toFixed(2)} sin(2π·${freq}t) ${dc !== 0 ? `+ ${dc.toFixed(2)}` : ''}`.trim(),
            samples,
            time,
            fs,
            'baseband',
            { messageFreqHz: freq, bandwidthHz: freq }
          );
          break;
        }
        case 'cosine': {
          const amp = getNumParam(node, 'amplitude', 1);
          const freq = getNumParam(node, 'frequency', 15000);
          const phaseRad = (getNumParam(node, 'phaseDeg', 0) * Math.PI) / 180;
          const dc = getNumParam(node, 'dcOffset', 0);
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = amp * Math.cos(2 * Math.PI * freq * (time[i] + phaseShiftSec) + phaseRad) + dc;
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `x(t) = ${amp.toFixed(2)} cos(2π·${freq}t)`,
            samples,
            time,
            fs,
            'baseband',
            { messageFreqHz: freq, bandwidthHz: freq }
          );
          break;
        }
        case 'square': {
          const amp = getNumParam(node, 'amplitude', 1);
          const freq = getNumParam(node, 'frequency', 1000);
          const phaseRad = (getNumParam(node, 'phaseDeg', 0) * Math.PI) / 180;
          const dc = getNumParam(node, 'dcOffset', 0);
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = (Math.sin(2 * Math.PI * freq * (time[i] + phaseShiftSec) + phaseRad) >= 0 ? amp : -amp) + dc;
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `x(t) = ${amp.toFixed(2)} sgn(sin(2π·${freq}t))`,
            samples,
            time,
            fs,
            'baseband',
            { messageFreqHz: freq, bandwidthHz: freq * 5 }
          );
          break;
        }
        case 'triangle': {
          const amp = getNumParam(node, 'amplitude', 1);
          const freq = getNumParam(node, 'frequency', 1000);
          const phaseRad = (getNumParam(node, 'phaseDeg', 0) * Math.PI) / 180;
          const dc = getNumParam(node, 'dcOffset', 0);
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = (2 * amp / Math.PI) * Math.asin(Math.sin(2 * Math.PI * freq * (time[i] + phaseShiftSec) + phaseRad)) + dc;
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `x(t) = ${amp.toFixed(2)} tri(2π·${freq}t)`,
            samples,
            time,
            fs,
            'baseband',
            { messageFreqHz: freq, bandwidthHz: freq * 3 }
          );
          break;
        }
        case 'pulse': {
          const amp = getNumParam(node, 'amplitude', 2);
          const freq = getNumParam(node, 'frequency', 500);
          const duty = Math.max(5, Math.min(95, getNumParam(node, 'dutyCycle', 35))) / 100;
          const dc = getNumParam(node, 'dcOffset', 0);
          for (let i = 0; i < sampleCount; i++) {
            const cyc = ((freq * (time[i] + phaseShiftSec)) % 1 + 1) % 1;
            samples[i] = (cyc < duty ? amp : 0) + dc;
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `x(t) = ${amp.toFixed(2)} rect(f=${freq}Hz, D=${Math.round(duty * 100)}%)`,
            samples,
            time,
            fs,
            'baseband',
            { messageFreqHz: freq, bandwidthHz: freq / duty }
          );
          break;
        }
        case 'dc': {
          const level = getNumParam(node, 'level', 1);
          samples.fill(level);
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `x(t) = ${level.toFixed(2)} V`,
            samples,
            time,
            fs,
            'baseband',
            { messageFreqHz: 0, bandwidthHz: 0 }
          );
          break;
        }
        case 'audio-input': {
          const amp = getNumParam(node, 'amplitude', 1);
          const freq = getNumParam(node, 'frequency', 600);
          if (node.customAudioSamples && node.customAudioSamples.length > 0) {
            const len = node.customAudioSamples.length;
            for (let i = 0; i < sampleCount; i++) {
              samples[i] = amp * node.customAudioSamples[i % len];
            }
          } else {
            for (let i = 0; i < sampleCount; i++) {
              const t = time[i] + phaseShiftSec;
              const env = 0.65 + 0.35 * Math.sin(2 * Math.PI * 120 * t);
              samples[i] =
                amp *
                env *
                (0.62 * Math.sin(2 * Math.PI * freq * t) +
                  0.26 * Math.sin(2 * Math.PI * 2.1 * freq * t + 0.4) +
                  0.12 * Math.sin(2 * Math.PI * 3.4 * freq * t + 1.1));
            }
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            node.customAudioName ? `audio[${node.customAudioName}]` : `speech_synth(f0=${freq} Hz)`,
            samples,
            time,
            fs,
            'baseband',
            { messageFreqHz: freq, bandwidthHz: freq * 3.5 }
          );
          break;
        }
        case 'custom-input': {
          const expr = getStrParam(node, 'expression', 'sin(2*pi*1000*t)');
          const scale = getNumParam(node, 'scale', 1);
          try {
            const evalFn = compileSignalExpression(expr);
            for (let i = 0; i < sampleCount; i++) {
              samples[i] = scale * evalFn(time[i] + phaseShiftSec);
            }
            primarySignal = makeSignal(
              `${node.id}-out`,
              `${node.label}`,
              `x(t) = ${scale !== 1 ? `${scale.toFixed(1)}·(` : ''}${expr}${scale !== 1 ? ')' : ''}`,
              samples,
              time,
              fs,
              'baseband'
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Invalid mathematical expression';
            error = `Formula error: ${msg}`;
            diagnostics.push({ severity: 'error', nodeId: node.id, message: `${node.label}: ${msg}` });
          }
          break;
        }

        // Basic Signal Processing
        case 'amplifier': {
          const inp = getPortInput(node.id, 'in')!;
          const rawGain = getNumParam(node, 'gain', 2);
          const unit = getStrParam(node, 'gainUnit', 'linear');
          const linearGain = unit === 'dB' ? Math.pow(10, rawGain / 20) : rawGain;
          for (let i = 0; i < sampleCount; i++) samples[i] = inp.samples[i] * linearGain;
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `y(t) = ${linearGain.toFixed(2)} · x(t)`,
            samples,
            time,
            fs,
            inp.metadata.domainHint,
            {
              carrierFreqHz: inp.metadata.carrierFreqHz,
              messageFreqHz: inp.metadata.messageFreqHz,
              bandwidthHz: inp.metadata.bandwidthHz,
            }
          );
          break;
        }
        case 'attenuator': {
          const inp = getPortInput(node.id, 'in')!;
          const rawAtt = getNumParam(node, 'attenuation', 6);
          const unit = getStrParam(node, 'unit', 'dB');
          const scale = unit === 'dB' ? Math.pow(10, -rawAtt / 20) : 1 / Math.max(0.05, rawAtt);
          for (let i = 0; i < sampleCount; i++) samples[i] = inp.samples[i] * scale;
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `y(t) = ${scale.toFixed(3)} · x(t)`,
            samples,
            time,
            fs,
            inp.metadata.domainHint,
            {
              carrierFreqHz: inp.metadata.carrierFreqHz,
              messageFreqHz: inp.metadata.messageFreqHz,
              bandwidthHz: inp.metadata.bandwidthHz,
            }
          );
          break;
        }
        case 'adder': {
          const x1 = getPortInput(node.id, 'in1')!;
          const x2 = getPortInput(node.id, 'in2')!;
          const w1 = getNumParam(node, 'weight1', 1);
          const w2 = getNumParam(node, 'weight2', 1);
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = w1 * x1.samples[i] + w2 * x2.samples[i];
          }
          const hint =
            x1.metadata.domainHint === 'passband' || x2.metadata.domainHint === 'passband'
              ? 'passband'
              : 'baseband';
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `y(t) = ${w1.toFixed(1)}·x₁(t) + ${w2.toFixed(1)}·x₂(t)`,
            samples,
            time,
            fs,
            hint,
            {
              carrierFreqHz: x1.metadata.carrierFreqHz ?? x2.metadata.carrierFreqHz,
              messageFreqHz: x1.metadata.messageFreqHz ?? x2.metadata.messageFreqHz,
            }
          );
          break;
        }
        case 'subtractor': {
          const x1 = getPortInput(node.id, 'in1')!;
          const x2 = getPortInput(node.id, 'in2')!;
          const scale = getNumParam(node, 'scale', 1);
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = scale * (x1.samples[i] - x2.samples[i]);
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `y(t) = ${scale.toFixed(1)}·(x₁(t) − x₂(t))`,
            samples,
            time,
            fs,
            x1.metadata.domainHint
          );
          break;
        }
        case 'multiplier': {
          const x1 = getPortInput(node.id, 'in1')!;
          const x2 = getPortInput(node.id, 'in2')!;
          const scale = getNumParam(node, 'scale', 1);
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = scale * x1.samples[i] * x2.samples[i];
          }
          const s1 = computeSignalStats(x1);
          const s2 = computeSignalStats(x2);
          const maxF = Math.max(s1.dominantFreqHz, s2.dominantFreqHz);
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `y(t) = ${scale.toFixed(1)}·x₁(t)·x₂(t)`,
            samples,
            time,
            fs,
            maxF > 4000 ? 'passband' : 'baseband',
            { carrierFreqHz: maxF > 4000 ? maxF : undefined }
          );
          break;
        }
        case 'integrator': {
          const inp = getPortInput(node.id, 'in')!;
          const gain = getNumParam(node, 'gain', 1000);
          const rmDc = getBoolParam(node, 'removeDc', true);
          const dt = 1 / fs;
          let acc = 0;
          for (let i = 0; i < sampleCount; i++) {
            acc += inp.samples[i] * dt;
            samples[i] = gain * acc;
          }
          const finalSamples = rmDc ? removeDcOffset(samples) : samples;
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `y(t) = ${gain} ∫ x(τ)dτ`,
            finalSamples,
            time,
            fs,
            'baseband'
          );
          break;
        }
        case 'differentiator': {
          const inp = getPortInput(node.id, 'in')!;
          const scale = getNumParam(node, 'scale', 0.0005);
          for (let i = 0; i < sampleCount; i++) {
            const diff =
              i === 0
                ? (inp.samples[1] - inp.samples[0]) * fs
                : (inp.samples[i] - inp.samples[i - 1]) * fs;
            samples[i] = scale * diff;
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `y(t) = ${scale} · dx/dt`,
            samples,
            time,
            fs,
            inp.metadata.domainHint
          );
          break;
        }
        case 'filter': {
          const inp = getPortInput(node.id, 'in')!;
          const mode = getStrParam(node, 'mode', 'lowpass');
          const cutoff = getNumParam(node, 'cutoffHz', 2500);
          const bw = getNumParam(node, 'bandwidthHz', 4000);
          let filtered: Float64Array;
          if (mode === 'highpass') {
            filtered = applySmoothHighPass(inp.samples, fs, cutoff);
          } else if (mode === 'bandpass') {
            filtered = applyBandPassFilter(inp.samples, fs, cutoff, bw / 2);
          } else {
            filtered = applySmoothLowPass(inp.samples, fs, cutoff);
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `Y(f) = H_${mode.toUpperCase()}(f_c=${cutoff} Hz)·X(f)`,
            filtered,
            time,
            fs,
            mode === 'bandpass' ? 'passband' : 'baseband',
            {
              carrierFreqHz: mode === 'bandpass' ? cutoff : undefined,
              bandwidthHz: mode === 'bandpass' ? bw : cutoff,
            }
          );
          break;
        }
        case 'noise-gen': {
          const rms = getNumParam(node, 'rmsV', 0.5);
          const noiseType = getStrParam(node, 'noiseType', 'white');
          const seed = getNumParam(node, 'seed', 101);
          const white = gaussianNoise(sampleCount, rms, seed);
          let outNoise = white;
          if (noiseType === 'pink') {
            outNoise = new Float64Array(sampleCount);
            let b0 = 0;
            let energy = 0;
            for (let i = 0; i < sampleCount; i++) {
              b0 = 0.94 * b0 + 0.06 * white[i];
              outNoise[i] = b0;
              energy += b0 * b0;
            }
            const curRms = Math.sqrt(energy / sampleCount) || 1;
            const gain = rms / curRms;
            for (let i = 0; i < sampleCount; i++) outNoise[i] *= gain;
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `n(t) ~ N(0, σ=${rms.toFixed(2)}V)`,
            outNoise,
            time,
            fs,
            'noise'
          );
          break;
        }

        // Modulation
        case 'am-mod': {
          const msg = getPortInput(node.id, 'msg')!;
          const car = getPortInput(node.id, 'carrier');
          const reqCar = getBoolParam(node, 'requireExternalCarrier', false);
          if (reqCar && !car) {
            error = 'External carrier wire required';
            diagnostics.push({ severity: 'error', nodeId: node.id, message: `${node.label}: connect "car" input.` });
            break;
          }
          const mu = getNumParam(node, 'modIndex', 0.8);
          const ac = getNumParam(node, 'carrierAmplitude', 1);
          const fcParam = getNumParam(node, 'carrierFrequency', 15000);

          let msgPeak = 0;
          for (let i = 0; i < sampleCount; i++) {
            const av = Math.abs(msg.samples[i]);
            if (av > msgPeak) msgPeak = av;
          }
          const msgNormScale = msgPeak > 1e-6 ? 1 / msgPeak : 1;

          let fcEff = fcParam;
          if (car) {
            const cStats = computeSignalStats(car);
            if (cStats.dominantFreqHz > 50) fcEff = cStats.dominantFreqHz;
            for (let i = 0; i < sampleCount; i++) {
              const env = 1 + mu * msg.samples[i] * msgNormScale;
              samples[i] = ac * env * car.samples[i];
            }
          } else {
            for (let i = 0; i < sampleCount; i++) {
              const env = 1 + mu * msg.samples[i] * msgNormScale;
              samples[i] = ac * env * Math.cos(2 * Math.PI * fcParam * (time[i] + phaseShiftSec));
            }
          }

          if (mu > 1) {
            warning = `Overmodulation detected (μ = ${mu.toFixed(2)} > 1.0)`;
          }
          const msgStats = computeSignalStats(msg);
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `s_AM(t) = ${ac.toFixed(1)}[1 + ${mu.toFixed(2)}·m_n(t)]·cos(2π·${Math.round(fcEff)}t)`,
            samples,
            time,
            fs,
            'passband',
            {
              carrierFreqHz: fcEff,
              messageFreqHz: msgStats.dominantFreqHz,
              bandwidthHz: Math.max(2000, msgStats.dominantFreqHz * 2),
              modulationIndex: mu,
            }
          );
          break;
        }
        case 'dsb-sc-mod': {
          const msg = getPortInput(node.id, 'msg')!;
          const car = getPortInput(node.id, 'carrier');
          const reqCar = getBoolParam(node, 'requireExternalCarrier', false);
          if (reqCar && !car) {
            error = 'External carrier wire required';
            diagnostics.push({ severity: 'error', nodeId: node.id, message: `${node.label}: connect "car" input.` });
            break;
          }
          const ac = getNumParam(node, 'carrierAmplitude', 1);
          const fcParam = getNumParam(node, 'carrierFrequency', 15000);
          let fcEff = fcParam;
          if (car) {
            const cStats = computeSignalStats(car);
            if (cStats.dominantFreqHz > 50) fcEff = cStats.dominantFreqHz;
            for (let i = 0; i < sampleCount; i++) samples[i] = ac * msg.samples[i] * car.samples[i];
          } else {
            for (let i = 0; i < sampleCount; i++) {
              samples[i] = ac * msg.samples[i] * Math.cos(2 * Math.PI * fcParam * (time[i] + phaseShiftSec));
            }
          }
          const msgStats = computeSignalStats(msg);
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `s_DSB(t) = ${ac.toFixed(1)}·m(t)·cos(2π·${Math.round(fcEff)}t)`,
            samples,
            time,
            fs,
            'passband',
            {
              carrierFreqHz: fcEff,
              messageFreqHz: msgStats.dominantFreqHz,
              bandwidthHz: Math.max(2000, msgStats.dominantFreqHz * 2),
            }
          );
          break;
        }
        case 'ssb-mod': {
          const msg = getPortInput(node.id, 'msg')!;
          const car = getPortInput(node.id, 'carrier');
          const sideband = getStrParam(node, 'sideband', 'USB');
          const ac = getNumParam(node, 'carrierAmplitude', 1);
          const fcParam = getNumParam(node, 'carrierFrequency', 15000);
          const sign = sideband === 'USB' ? -1 : 1;
          const mHat = hilbertTransform(msg.samples);
          let fcEff = fcParam;
          if (car) {
            const cStats = computeSignalStats(car);
            if (cStats.dominantFreqHz > 50) fcEff = cStats.dominantFreqHz;
            const carQ = hilbertTransform(car.samples);
            for (let i = 0; i < sampleCount; i++) {
              samples[i] = ac * (msg.samples[i] * car.samples[i] + sign * mHat[i] * carQ[i]);
            }
          } else {
            for (let i = 0; i < sampleCount; i++) {
              const theta = 2 * Math.PI * fcParam * (time[i] + phaseShiftSec);
              samples[i] = ac * (msg.samples[i] * Math.cos(theta) + sign * mHat[i] * Math.sin(theta));
            }
          }
          const msgStats = computeSignalStats(msg);
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `s_${sideband}(t) = ${ac.toFixed(1)}[m(t)cos(ω_ct) ${sign < 0 ? '−' : '+'} m̂(t)sin(ω_ct)]`,
            samples,
            time,
            fs,
            'passband',
            { carrierFreqHz: fcEff, messageFreqHz: msgStats.dominantFreqHz, bandwidthHz: msgStats.dominantFreqHz }
          );
          break;
        }
        case 'fm-mod': {
          const msg = getPortInput(node.id, 'msg')!;
          const car = getPortInput(node.id, 'carrier');
          const ac = getNumParam(node, 'carrierAmplitude', 1);
          const fcParam = getNumParam(node, 'carrierFrequency', 15000);
          const kf = getNumParam(node, 'freqSensitivity', 3000);

          let fcEff = fcParam;
          let acEff = ac;
          if (car) {
            const cStats = computeSignalStats(car);
            if (cStats.dominantFreqHz > 50) fcEff = cStats.dominantFreqHz;
            if (cStats.peakV > 1e-3) acEff = ac * cStats.peakV;
          }

          let phaseAcc = 0;
          const dt = 1 / fs;
          for (let i = 0; i < sampleCount; i++) {
            phaseAcc += 2 * Math.PI * kf * msg.samples[i] * dt;
            samples[i] = acEff * Math.cos(2 * Math.PI * fcEff * (time[i] + phaseShiftSec) + phaseAcc);
          }
          const msgStats = computeSignalStats(msg);
          const deltaF = kf * Math.max(0.1, msgStats.peakV);
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `s_FM(t) = ${acEff.toFixed(1)} cos(2π·${Math.round(fcEff)}t + 2π·${kf}∫m(τ)dτ)`,
            samples,
            time,
            fs,
            'passband',
            {
              carrierFreqHz: fcEff,
              messageFreqHz: msgStats.dominantFreqHz,
              bandwidthHz: 2 * (deltaF + msgStats.dominantFreqHz),
            }
          );
          break;
        }
        case 'pm-mod': {
          const msg = getPortInput(node.id, 'msg')!;
          const car = getPortInput(node.id, 'carrier');
          const ac = getNumParam(node, 'carrierAmplitude', 1);
          const fcParam = getNumParam(node, 'carrierFrequency', 15000);
          const kp = getNumParam(node, 'phaseSensitivity', 2.0);
          let fcEff = fcParam;
          let acEff = ac;
          if (car) {
            const cStats = computeSignalStats(car);
            if (cStats.dominantFreqHz > 50) fcEff = cStats.dominantFreqHz;
            if (cStats.peakV > 1e-3) acEff = ac * cStats.peakV;
          }
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = acEff * Math.cos(2 * Math.PI * fcEff * (time[i] + phaseShiftSec) + kp * msg.samples[i]);
          }
          const msgStats = computeSignalStats(msg);
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `s_PM(t) = ${acEff.toFixed(1)} cos(2π·${Math.round(fcEff)}t + ${kp.toFixed(1)}·m(t))`,
            samples,
            time,
            fs,
            'passband',
            { carrierFreqHz: fcEff, messageFreqHz: msgStats.dominantFreqHz }
          );
          break;
        }

        // Demodulation
        case 'am-demod': {
          const inp = getPortInput(node.id, 'in')!;
          const lpf = getNumParam(node, 'lpfCutoffHz', 2500);
          const rmDc = getBoolParam(node, 'removeDc', true);
          const rect = new Float64Array(sampleCount);
          const scale = Math.PI / 2;
          for (let i = 0; i < sampleCount; i++) rect[i] = Math.abs(inp.samples[i]) * scale;
          const filtered = applySmoothLowPass(rect, fs, lpf);
          const outSamples = rmDc ? removeDcOffset(filtered) : filtered;
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `m̂(t) = ${rmDc ? 'DC_Block{' : ''}LPF(|r(t)|, f_c=${lpf}Hz)${rmDc ? '}' : ''}`,
            outSamples,
            time,
            fs,
            'baseband',
            { bandwidthHz: lpf }
          );
          break;
        }
        case 'envelope-detector': {
          const inp = getPortInput(node.id, 'in')!;
          const rcMs = getNumParam(node, 'rcTimeConstantMs', 0.15);
          const rmDc = getBoolParam(node, 'removeDc', true);
          const rc = Math.max(1e-5, rcMs / 1000);
          const decay = Math.exp(-1 / (fs * rc));
          const env = new Float64Array(sampleCount);
          let v = Math.max(0, inp.samples[0] ?? 0);
          for (let i = 0; i < sampleCount; i++) {
            const x = inp.samples[i];
            if (x > v) v = x;
            else v *= decay;
            env[i] = v;
          }
          const lpfCutoff = Math.max(2000, Math.min(8000, 1 / (Math.PI * rc)));
          const smoothed = applySmoothLowPass(env, fs, lpfCutoff);
          const outSamples = rmDc ? removeDcOffset(smoothed) : smoothed;
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `env(t) = RC_Diode(r(t), τ=${rcMs.toFixed(2)}ms)`,
            outSamples,
            time,
            fs,
            'baseband'
          );
          break;
        }
        case 'coherent-detector': {
          const inp = getPortInput(node.id, 'in')!;
          const lo = getPortInput(node.id, 'lo');
          const fc = getNumParam(node, 'carrierFrequency', inp.metadata.carrierFreqHz ?? 15000);
          const errRad = (getNumParam(node, 'phaseErrorDeg', 0) * Math.PI) / 180;
          const lpf = getNumParam(node, 'lpfCutoffHz', 2500);
          const mixed = new Float64Array(sampleCount);
          if (lo) {
            const loQ = hilbertTransform(lo.samples);
            for (let i = 0; i < sampleCount; i++) {
              const ref = lo.samples[i] * Math.cos(errRad) - loQ[i] * Math.sin(errRad);
              mixed[i] = 2 * inp.samples[i] * ref;
            }
          } else {
            for (let i = 0; i < sampleCount; i++) {
              mixed[i] = 2 * inp.samples[i] * Math.cos(2 * Math.PI * fc * (time[i] + phaseShiftSec) + errRad);
            }
          }
          const recovered = applySmoothLowPass(mixed, fs, lpf);
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `m̂(t) = LPF{2·r(t)·cos(2π·${Math.round(fc)}t)}`,
            recovered,
            time,
            fs,
            'baseband',
            { bandwidthHz: lpf }
          );
          break;
        }
        case 'fm-demod': {
          const inp = getPortInput(node.id, 'in')!;
          const kf = getNumParam(node, 'freqSensitivity', 3000);
          const lpf = getNumParam(node, 'lpfCutoffHz', 2500);
          const q = hilbertTransform(inp.samples);
          const instFreq = new Float64Array(sampleCount);
          let prevAngle = Math.atan2(q[0] ?? 0, inp.samples[0] ?? 1);
          for (let i = 1; i < sampleCount; i++) {
            const angle = Math.atan2(q[i], inp.samples[i]);
            let dTheta = angle - prevAngle;
            if (dTheta > Math.PI) dTheta -= 2 * Math.PI;
            if (dTheta < -Math.PI) dTheta += 2 * Math.PI;
            prevAngle = angle;
            instFreq[i] = (dTheta * fs) / (2 * Math.PI);
          }
          instFreq[0] = instFreq[1] ?? 0;
          instFreq[sampleCount - 1] = instFreq[sampleCount - 2] ?? 0;
          const zeroMeanFreq = removeDcOffset(instFreq);
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = zeroMeanFreq[i] / Math.max(10, kf);
          }
          const recovered = applySmoothLowPass(samples, fs, lpf);
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `m̂(t) = LPF{(1/2πk_f)·dφ/dt}`,
            recovered,
            time,
            fs,
            'baseband',
            { bandwidthHz: lpf }
          );
          break;
        }
        case 'pm-demod': {
          const inp = getPortInput(node.id, 'in')!;
          const fc = getNumParam(node, 'carrierFrequency', inp.metadata.carrierFreqHz ?? 15000);
          const kp = getNumParam(node, 'phaseSensitivity', 2.0);
          const lpf = getNumParam(node, 'lpfCutoffHz', 2500);
          const q = hilbertTransform(inp.samples);
          const unwrapped = new Float64Array(sampleCount);
          let prevRaw = Math.atan2(q[0] ?? 0, inp.samples[0] ?? 1);
          let acc = prevRaw;
          unwrapped[0] = acc;
          for (let i = 1; i < sampleCount; i++) {
            const raw = Math.atan2(q[i], inp.samples[i]);
            let d = raw - prevRaw;
            if (d > Math.PI) d -= 2 * Math.PI;
            if (d < -Math.PI) d += 2 * Math.PI;
            acc += d;
            prevRaw = raw;
            unwrapped[i] = acc - 2 * Math.PI * fc * (time[i] + phaseShiftSec);
          }
          unwrapped[0] -= 2 * Math.PI * fc * phaseShiftSec;
          const zeroMeanPhase = removeDcOffset(unwrapped);
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = zeroMeanPhase[i] / Math.max(0.05, kp);
          }
          const recovered = applySmoothLowPass(samples, fs, lpf);
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `m̂(t) = LPF{(φ(t) − 2π·${Math.round(fc)}t) / ${kp.toFixed(1)}}`,
            recovered,
            time,
            fs,
            'baseband',
            { bandwidthHz: lpf }
          );
          break;
        }

        // Communication Channel
        case 'awgn-channel': {
          const inp = getPortInput(node.id, 'in')!;
          const ideal = getBoolParam(node, 'idealChannel', false);
          if (ideal) {
            for (let i = 0; i < sampleCount; i++) samples[i] = inp.samples[i];
            primarySignal = {
              ...makeSignal(
                `${node.id}-out`,
                `${node.label}`,
                `r(t) = s(t)  (IDEAL CHANNEL)`,
                samples,
                time,
                fs,
                inp.metadata.domainHint,
                {
                  carrierFreqHz: inp.metadata.carrierFreqHz,
                  messageFreqHz: inp.metadata.messageFreqHz,
                  bandwidthHz: inp.metadata.bandwidthHz,
                }
              ),
              signalDomainType: inp.signalDomainType,
              binaryBits: inp.binaryBits,
              recoveredBits: inp.recoveredBits,
              iqConstellation: inp.iqConstellation,
              eyeTraces: inp.eyeTraces,
              lineCodeScheme: inp.lineCodeScheme,
              samplingInfo: inp.samplingInfo,
              quantizationInfo: inp.quantizationInfo,
            };
            break;
          }
          const noiseOn = getBoolParam(node, 'noiseEnabled', true);
          const snrDb = getNumParam(node, 'snrDb', 18);
          const nGain = getNumParam(node, 'noisePowerGain', 1);
          const seed = getNumParam(node, 'seed', 42);
          let pSig = 0;
          for (let i = 0; i < sampleCount; i++) pSig += inp.samples[i] * inp.samples[i];
          pSig = Math.max(1e-6, pSig / sampleCount);
          const noise = noiseOn
            ? gaussianNoise(sampleCount, nGain * Math.sqrt(pSig / Math.pow(10, snrDb / 10)), seed)
            : new Float64Array(sampleCount);
          for (let i = 0; i < sampleCount; i++) samples[i] = inp.samples[i] + noise[i];
          primarySignal = {
            ...makeSignal(
              `${node.id}-out`,
              `${node.label}`,
              noiseOn ? `r(t) = s(t) + n(t)  (SNR=${snrDb} dB)` : `r(t) = s(t) (Noise Bypassed)`,
              samples,
              time,
              fs,
              inp.metadata.domainHint,
              {
                carrierFreqHz: inp.metadata.carrierFreqHz,
                messageFreqHz: inp.metadata.messageFreqHz,
                bandwidthHz: inp.metadata.bandwidthHz,
              }
            ),
            signalDomainType: inp.signalDomainType,
            binaryBits: inp.binaryBits,
            recoveredBits: inp.recoveredBits,
            iqConstellation: inp.iqConstellation,
            eyeTraces: inp.eyeTraces,
            lineCodeScheme: inp.lineCodeScheme,
            samplingInfo: inp.samplingInfo,
            quantizationInfo: inp.quantizationInfo,
          };
          break;
        }
        case 'bandpass-channel': {
          const inp = getPortInput(node.id, 'in')!;
          if (getBoolParam(node, 'idealChannel', false)) {
            for (let i = 0; i < sampleCount; i++) samples[i] = inp.samples[i];
            primarySignal = makeSignal(`${node.id}-out`, `${node.label}`, 'r(t) = s(t) (IDEAL CHANNEL)', samples, time, fs, inp.metadata.domainHint, {
              carrierFreqHz: inp.metadata.carrierFreqHz,
              messageFreqHz: inp.metadata.messageFreqHz,
              bandwidthHz: inp.metadata.bandwidthHz,
            });
            break;
          }
          const center = getNumParam(node, 'centerFreqHz', 15000);
          const bw = getNumParam(node, 'bandwidthHz', 6000);
          const lossDb = getNumParam(node, 'attenuationDb', 2);
          const alpha = Math.pow(10, -lossDb / 20);
          const bpf = applyBandPassFilter(inp.samples, fs, center, bw / 2);
          for (let i = 0; i < sampleCount; i++) samples[i] = alpha * bpf[i];
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `Y(f) = ${alpha.toFixed(2)}·H_BPF(f_c=${center}Hz, BW=${bw}Hz)·X(f)`,
            samples,
            time,
            fs,
            'passband',
            { carrierFreqHz: center, bandwidthHz: bw }
          );
          break;
        }
        case 'lowpass-channel': {
          const inp = getPortInput(node.id, 'in')!;
          if (getBoolParam(node, 'idealChannel', false)) {
            for (let i = 0; i < sampleCount; i++) samples[i] = inp.samples[i];
            primarySignal = makeSignal(`${node.id}-out`, `${node.label}`, 'r(t) = s(t) (IDEAL CHANNEL)', samples, time, fs, inp.metadata.domainHint, {
              carrierFreqHz: inp.metadata.carrierFreqHz,
              messageFreqHz: inp.metadata.messageFreqHz,
              bandwidthHz: inp.metadata.bandwidthHz,
            });
            break;
          }
          const cutoff = getNumParam(node, 'cutoffHz', 4000);
          const lossDb = getNumParam(node, 'attenuationDb', 1.5);
          const alpha = Math.pow(10, -lossDb / 20);
          const lpf = applySmoothLowPass(inp.samples, fs, cutoff);
          for (let i = 0; i < sampleCount; i++) samples[i] = alpha * lpf[i];
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `Y(f) = ${alpha.toFixed(2)}·H_LPF(${cutoff}Hz)·X(f)`,
            samples,
            time,
            fs,
            'baseband',
            { bandwidthHz: cutoff }
          );
          break;
        }
        case 'attenuation-channel': {
          const inp = getPortInput(node.id, 'in')!;
          if (getBoolParam(node, 'idealChannel', false)) {
            for (let i = 0; i < sampleCount; i++) samples[i] = inp.samples[i];
            primarySignal = makeSignal(`${node.id}-out`, `${node.label}`, 'r(t) = s(t) (IDEAL CHANNEL)', samples, time, fs, inp.metadata.domainHint, {
              carrierFreqHz: inp.metadata.carrierFreqHz,
              messageFreqHz: inp.metadata.messageFreqHz,
              bandwidthHz: inp.metadata.bandwidthHz,
            });
            break;
          }
          const lossDb = getNumParam(node, 'attenuationDb', 6);
          const alpha = Math.pow(10, -lossDb / 20);
          for (let i = 0; i < sampleCount; i++) samples[i] = alpha * inp.samples[i];
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `r(t) = ${alpha.toFixed(3)} · s(t)  (−${lossDb} dB)`,
            samples,
            time,
            fs,
            inp.metadata.domainHint,
            {
              carrierFreqHz: inp.metadata.carrierFreqHz,
              messageFreqHz: inp.metadata.messageFreqHz,
              bandwidthHz: inp.metadata.bandwidthHz,
            }
          );
          break;
        }
        case 'custom-channel': {
          const inp = getPortInput(node.id, 'in')!;
          if (getBoolParam(node, 'idealChannel', false)) {
            for (let i = 0; i < sampleCount; i++) samples[i] = inp.samples[i];
            primarySignal = {
              ...makeSignal(`${node.id}-out`, `${node.label}`, 'r(t) = s(t) (IDEAL CHANNEL)', samples, time, fs, inp.metadata.domainHint, {
                carrierFreqHz: inp.metadata.carrierFreqHz,
                messageFreqHz: inp.metadata.messageFreqHz,
                bandwidthHz: inp.metadata.bandwidthHz,
              }),
              signalDomainType: inp.signalDomainType,
              binaryBits: inp.binaryBits,
              recoveredBits: inp.recoveredBits,
              iqConstellation: inp.iqConstellation,
              eyeTraces: inp.eyeTraces,
              lineCodeScheme: inp.lineCodeScheme,
              samplingInfo: inp.samplingInfo,
              quantizationInfo: inp.quantizationInfo,
            };
            break;
          }
          const lossDb = getNumParam(node, 'attenuationDb', 3);
          const noiseOn = getBoolParam(node, 'noiseEnabled', true);
          const snrDb = getNumParam(node, 'snrDb', 22);
          const mpOn = getBoolParam(node, 'multipathEnabled', false);
          const mpDelayMs = getNumParam(node, 'multipathDelayMs', 0.25);
          const mpGain = getNumParam(node, 'multipathGain', 0.35);
          const alpha = Math.pow(10, -lossDb / 20);
          const delaySamples = Math.max(1, Math.round((mpDelayMs / 1000) * fs));

          let pSig = 0;
          for (let i = 0; i < sampleCount; i++) {
            const echo = mpOn && i >= delaySamples ? mpGain * inp.samples[i - delaySamples] : 0;
            const s = alpha * (inp.samples[i] + echo);
            samples[i] = s;
            pSig += s * s;
          }
          pSig = Math.max(1e-6, pSig / sampleCount);
          if (noiseOn) {
            const noise = gaussianNoise(sampleCount, Math.sqrt(pSig / Math.pow(10, snrDb / 10)), 77);
            for (let i = 0; i < sampleCount; i++) samples[i] += noise[i];
          }
          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            `r(t) = α[s(t)${mpOn ? `+${mpGain}s(t−τ)` : ''}]${noiseOn ? `+n(t)` : ''}`,
            samples,
            time,
            fs,
            inp.metadata.domainHint,
            {
              carrierFreqHz: inp.metadata.carrierFreqHz,
              messageFreqHz: inp.metadata.messageFreqHz,
              bandwidthHz: inp.metadata.bandwidthHz,
            }
          );
          break;
        }

        case 'fspl-channel':
        case 'ionospheric-channel':
        case 'multipath-2d-channel':
        case 'rayleigh-channel':
        case 'rician-channel': {
          const inp = getPortInput(node.id, 'in')!;
          if (getBoolParam(node, 'idealChannel', false)) {
            primarySignal = makeSignal(
              `${node.id}-out`,
              `${node.label} [IDEAL]`,
              'r(t) = s(t) [IDEAL BYPASS]',
              new Float64Array(inp.samples),
              time,
              fs,
              inp.metadata.domainHint,
              {
                carrierFreqHz: inp.metadata.carrierFreqHz,
                messageFreqHz: inp.metadata.messageFreqHz,
                bandwidthHz: inp.metadata.bandwidthHz,
              }
            );
            break;
          }

          const modelMap: Record<string, PropagationChannelModel> = {
            'fspl-channel': 'fspl',
            'ionospheric-channel': 'ionospheric',
            'multipath-2d-channel': 'multipath-2d',
            'rayleigh-channel': 'rayleigh',
            'rician-channel': 'rician',
          };
          const model = modelMap[node.kind];
          const propOut = applyPropagationModelToSignal(inp, model, {
            distanceKm: getNumParam(node, 'distanceKm', 2),
            carrierFreqMHz: getNumParam(node, 'carrierFreqMHz', model === 'ionospheric' ? 7.2 : 900),
            txPowerDbm: getNumParam(node, 'txPowerDbm', 20),
            txGainDbi: getNumParam(node, 'txGainDbi', 2),
            rxGainDbi: getNumParam(node, 'rxGainDbi', 2),
            noiseEnabled: getBoolParam(node, 'noiseEnabled', model === 'rayleigh' || model === 'rician'),
            snrDb: getNumParam(node, 'snrDb', 22),
            noiseSeed: Math.round(getNumParam(node, 'seed', 42)),
            ionospheric:
              model === 'ionospheric'
                ? {
                    carrierFreqMHz: getNumParam(node, 'carrierFreqMHz', 7.2),
                    rxDistanceKm: getNumParam(node, 'rxDistanceKm', 950),
                    virtualHeightKm: getNumParam(node, 'virtualHeightKm', 310),
                    condition: getStrParam(node, 'condition', 'moderate') as IonosphericCondition,
                    timeOfDay: getStrParam(node, 'timeOfDay', 'day') as IonosphericTimeOfDay,
                  }
                : undefined,
            multipath2D:
              model === 'multipath-2d'
                ? {
                    carrierFreqMHz: getNumParam(node, 'carrierFreqMHz', 900),
                    rx: { x: getNumParam(node, 'rxX', 490), y: 24 },
                    groundReflectionCoeff: getNumParam(node, 'groundRefl', 0.55),
                    maxReflections: Math.round(getNumParam(node, 'maxReflections', 2)),
                  }
                : undefined,
            rayleighDopplerHz: getNumParam(node, 'dopplerHz', 18),
            ricianKFactorDb: getNumParam(node, 'kFactorDb', 8),
          });

          primarySignal = makeSignal(
            `${node.id}-out`,
            `${node.label}`,
            propOut.summary,
            propOut.samples,
            time,
            fs,
            inp.metadata.domainHint,
            {
              carrierFreqHz: inp.metadata.carrierFreqHz,
              messageFreqHz: inp.metadata.messageFreqHz,
              bandwidthHz: inp.metadata.bandwidthHz,
            }
          );
          break;
        }

        // Measurement & Adaptive Visualization Output Blocks
        case 'oscilloscope':
        case 'spectrum-analyzer':
        case 'signal-display':
        case 'frequency-counter':
        case 'time-output':
        case 'freq-output':
        case 'audio-output':
        case 'binary-output':
        case 'sampled-output':
        case 'quantized-output':
        case 'reconstructed-output':
        case 'constellation-output':
        case 'eye-output':
        case 'video-output':
        case 'fft2d-output': {
          const inp = getPortInput(node.id, 'in')!;
          primarySignal = inp;
          break;
        }

        default: {
          const digitalRes = executeDigitalLabBlock(
            node,
            (portId) => getPortInput(node.id, portId),
            time,
            fs,
            sampleCount
          );
          if (digitalRes?.signal) {
            primarySignal = digitalRes.signal;
          }
          if (digitalRes?.warning) {
            warning = digitalRes.warning;
          }
          break;
        }
      }
    }

    if (primarySignal) {
      const s = computeSignalStats(primarySignal);
      for (const outPort of def.outputs) {
        outputs[outPort.id] = primarySignal;
        stats[outPort.id] = s;
      }
      nodeResults[node.id] = {
        nodeId: node.id,
        outputs,
        stats,
        primarySignal,
        primaryStats: s,
        error,
        warning,
      };
    } else {
      nodeResults[node.id] = {
        nodeId: node.id,
        outputs,
        stats,
        error,
        warning,
      };
    }

    // Populate wireSignals for every outgoing wire from this node
    for (const wire of outgoing.get(node.id) ?? []) {
      const sig = outputs[wire.fromPortId];
      if (!sig) continue;
      const toNode = nodeMap.get(wire.toNodeId);
      if (!toNode) continue;
      const fromDef = LAB_BLOCK_CATALOG[node.kind];
      const toDef = LAB_BLOCK_CATALOG[toNode.kind];
      const fromPort = fromDef.outputs.find((p) => p.id === wire.fromPortId);
      const toPort = toDef.inputs.find((p) => p.id === wire.toPortId);
      const wireStats = stats[wire.fromPortId] ?? computeSignalStats(sig);
      wireSignals[wire.id] = {
        wire,
        signal: sig,
        stats: wireStats,
        sourceNodeLabel: node.label,
        targetNodeLabel: toNode.label,
        sourcePortLabel: fromPort?.label ?? wire.fromPortId,
        targetPortLabel: toPort?.label ?? wire.toPortId,
        role: fromPort?.emitsRole ?? 'any',
      };
    }
  }

  return {
    fs,
    sampleCount,
    executionOrder,
    nodeResults,
    wireSignals,
    diagnostics,
    hasErrors: diagnostics.some((d) => d.severity === 'error'),
  };
}
