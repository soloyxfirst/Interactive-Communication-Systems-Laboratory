import React, { useMemo } from 'react';
import { AlertCircle, Trash2 } from 'lucide-react';
import { computeSpectrum } from '../../dsp/fft';
import { LAB_BLOCK_CATALOG } from '../../lab/catalog';
import type { LabNode, LabNodeResult, LabWire } from '../../lab/types';

export interface PortPoint {
  x: number;
  y: number;
  side: 'left' | 'right' | 'top' | 'bottom';
}

export function getNodePortPosition(
  node: LabNode,
  portId: string,
  direction: 'in' | 'out'
): PortPoint {
  const def = LAB_BLOCK_CATALOG[node.kind];
  const ports = direction === 'in' ? def.inputs : def.outputs;
  const idx = Math.max(
    0,
    ports.findIndex((p) => p.id === portId)
  );
  const count = Math.max(1, ports.length);
  const frac = (idx + 1) / (count + 1);

  const rot = node.rotation % 360;
  if (rot === 90) {
    return direction === 'in'
      ? { x: node.x + node.width * frac, y: node.y, side: 'top' }
      : { x: node.x + node.width * frac, y: node.y + node.height, side: 'bottom' };
  }
  if (rot === 180) {
    return direction === 'in'
      ? { x: node.x + node.width, y: node.y + node.height * frac, side: 'right' }
      : { x: node.x, y: node.y + node.height * frac, side: 'left' };
  }
  if (rot === 270) {
    return direction === 'in'
      ? { x: node.x + node.width * frac, y: node.y + node.height, side: 'bottom' }
      : { x: node.x + node.width * frac, y: node.y, side: 'top' };
  }

  return direction === 'in'
    ? { x: node.x, y: node.y + node.height * frac, side: 'left' }
    : { x: node.x + node.width, y: node.y + node.height * frac, side: 'right' };
}

interface LabBlockNodeProps {
  node: LabNode;
  result?: LabNodeResult;
  wires: LabWire[];
  isSelected: boolean;
  isDraggingWireFrom: { nodeId: string; portId: string; direction: 'in' | 'out' } | null;
  onMouseDownBody: (e: React.MouseEvent, nodeId: string) => void;
  onMouseDownResize: (e: React.MouseEvent, nodeId: string) => void;
  onPortPointerDown: (
    e: React.MouseEvent,
    nodeId: string,
    portId: string,
    direction: 'in' | 'out'
  ) => void;
  onPortPointerUp: (
    e: React.MouseEvent,
    nodeId: string,
    portId: string,
    direction: 'in' | 'out'
  ) => void;
  onDeleteNode: (nodeId: string) => void;
  onInspectNodeOutput: (nodeId: string) => void;
}

const CATEGORY_ACCENT: Record<string, string> = {
  sources: 'bg-[#edf4ff] border-[#1d5bbf]/30 text-[#163458]',
  processing: 'bg-slate-50 border-slate-200 text-[#163458]',
  sampling: 'bg-indigo-50/80 border-indigo-200 text-indigo-950',
  modulation: 'bg-[#eef6ff] border-[#163458]/25 text-[#163458]',
  'digital-mod': 'bg-sky-50 border-sky-200 text-sky-950',
  'digital-demod': 'bg-teal-50 border-teal-200 text-teal-950',
  demodulation: 'bg-[#ecfdf5] border-emerald-200 text-emerald-950',
  channel: 'bg-amber-50/70 border-amber-200 text-amber-950',
  measurement: 'bg-slate-100 border-slate-300 text-[#163458]',
};

export const LabBlockNode: React.FC<LabBlockNodeProps> = ({
  node,
  result,
  wires,
  isSelected,
  isDraggingWireFrom,
  onMouseDownBody,
  onMouseDownResize,
  onPortPointerDown,
  onPortPointerUp,
  onDeleteNode,
  onInspectNodeOutput,
}) => {
  const def = LAB_BLOCK_CATALOG[node.kind];
  const sig = result?.primarySignal;
  const stats = result?.primaryStats;

  const sparklinePath = useMemo(() => {
    if (!sig || sig.samples.length < 4) return '';
    const count = Math.min(360, sig.samples.length);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < count; i++) {
      const v = sig.samples[i];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const span = Math.max(0.05, max - min);
    const pts: string[] = [];
    const steps = 64;
    for (let s = 0; s < steps; s++) {
      const idx = Math.floor((s / (steps - 1)) * (count - 1));
      const x = (s / (steps - 1)) * 100;
      const y = 30 - ((sig.samples[idx] - min) / span) * 26 - 2;
      pts.push(`${s === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [sig]);

  const spectrumBars = useMemo(() => {
    if ((node.kind !== 'spectrum-analyzer' && node.kind !== 'freq-output') || !sig) return null;
    const spec = computeSpectrum(sig, 512, 'hann');
    const bins = 28;
    const maxK = Math.min(spec.magnitudesLinear.length - 1, 180);
    const maxMag = Math.max(0.05, spec.peakMagnitude);
    const bars: number[] = [];
    for (let b = 0; b < bins; b++) {
      const k0 = Math.floor((b / bins) * maxK);
      const k1 = Math.max(k0 + 1, Math.floor(((b + 1) / bins) * maxK));
      let peak = 0;
      for (let k = k0; k < k1; k++) {
        if (spec.magnitudesLinear[k] > peak) peak = spec.magnitudesLinear[k];
      }
      bars.push(Math.min(1, peak / maxMag));
    }
    return bars;
  }, [node.kind, sig]);

  const isIdealChannel = def.category === 'channel' && Boolean(node.params.idealChannel);
  const hasError = Boolean(result?.error);
  const headerTone = isIdealChannel
    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
    : CATEGORY_ACCENT[def.category] ?? CATEGORY_ACCENT.processing;

  return (
    <div
      data-testid={`lab-node-${node.id}`}
      style={{
        left: node.x,
        top: node.y,
        width: node.width,
        height: node.height,
      }}
      onMouseDown={(e) => onMouseDownBody(e, node.id)}
      onDoubleClick={() => onInspectNodeOutput(node.id)}
      className={`absolute select-none rounded-xl bg-white border transition-shadow cursor-move flex flex-col ${
        isSelected
          ? 'border-[#1d5bbf] ring-2 ring-[#1d5bbf]/25 shadow-md z-20'
          : hasError
            ? 'border-amber-400 shadow-sm z-10'
            : 'border-slate-300 hover:border-[#1d5bbf]/70 shadow-sm z-10'
      }`}
    >
      {/* Header Bar */}
      <div
        className={`px-2.5 py-1.5 rounded-t-[11px] border-b flex items-center justify-between gap-1.5 ${headerTone}`}
      >
        <div className="min-w-0 flex items-center gap-1.5">
          <div className="text-[11px] font-bold leading-tight truncate">{node.label}</div>
          {isIdealChannel && (
            <span className="px-1 py-0.2 rounded bg-emerald-600 text-white text-[8px] font-bold tracking-wide shrink-0">
              IDEAL
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {hasError && (
            <span title={result?.error} className="text-amber-600">
              <AlertCircle className="w-3.5 h-3.5" />
            </span>
          )}
          {isSelected && (
            <button
              type="button"
              aria-label={`Delete ${node.label}`}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onDeleteNode(node.id);
              }}
              className="p-0.5 rounded hover:bg-red-100 text-slate-400 hover:text-red-600 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Block Body Preview */}
      <div className="flex-1 px-2.5 py-1.5 flex flex-col justify-between overflow-hidden">
        {result?.error ? (
          <div className="text-[10px] text-amber-700 leading-snug line-clamp-2 my-auto">
            {result.error}
          </div>
        ) : node.kind === 'signal-display' && stats ? (
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[10px] tabular-nums my-auto">
            <span className="text-slate-500">V_pk</span>
            <span className="text-right font-semibold text-[#163458]">{stats.peakV.toFixed(2)}V</span>
            <span className="text-slate-500">V_rms</span>
            <span className="text-right font-semibold text-[#163458]">{stats.rmsV.toFixed(2)}V</span>
            <span className="text-slate-500">DC</span>
            <span className="text-right text-slate-700">{stats.dcOffsetV.toFixed(2)}V</span>
          </div>
        ) : node.kind === 'frequency-counter' && stats ? (
          <div className="my-auto text-center">
            <div className="font-mono text-sm font-bold text-[#1d5bbf] tabular-nums">
              {stats.dominantFreqHz >= 1000
                ? `${(stats.dominantFreqHz / 1000).toFixed(2)} kHz`
                : `${stats.dominantFreqHz.toFixed(1)} Hz`}
            </div>
            <div className="text-[10px] font-mono text-slate-500 tabular-nums">
              OBW {Math.round(stats.occupiedBandwidthHz)} Hz
            </div>
          </div>
        ) : (node.kind === 'spectrum-analyzer' || node.kind === 'freq-output') && spectrumBars ? (
          <div className="h-9 flex items-end gap-[2px] pt-1">
            {spectrumBars.map((h, i) => (
              <div
                key={i}
                style={{ height: `${Math.max(8, h * 100)}%` }}
                className="flex-1 bg-[#1d5bbf]/80 rounded-t-[1px]"
              />
            ))}
          </div>
        ) : node.kind === 'binary-output' && sig ? (
          <div className="my-auto text-center space-y-0.5">
            <div className="font-mono text-[10px] font-bold text-[#163458] tracking-widest truncate">
              {(sig.recoveredBits ?? sig.binaryBits)?.slice(0, 14).join('') ?? 'No bits'}
            </div>
            <div className="text-[9px] font-mono text-slate-500">
              {sig.ber !== undefined ? `BER ${(sig.ber * 100).toFixed(1)}%` : `${(sig.binaryBits ?? []).length} bits`}
            </div>
          </div>
        ) : node.kind === 'constellation-output' && sig ? (
          sig.iqConstellation && sig.iqConstellation.length > 0 ? (
            <svg viewBox="0 0 100 36" className="w-full h-9">
              <line x1="50" y1="2" x2="50" y2="34" stroke="#e2e8f0" strokeWidth="0.8" />
              <line x1="15" y1="18" x2="85" y2="18" stroke="#e2e8f0" strokeWidth="0.8" />
              {sig.iqConstellation.slice(0, 32).map((pt, idx) => {
                const dist =
                  pt.idealI !== undefined && pt.idealQ !== undefined
                    ? Math.hypot(pt.i - pt.idealI, pt.q - pt.idealQ)
                    : 0;
                return (
                  <circle
                    key={idx}
                    cx={50 + Math.max(-1.6, Math.min(1.6, pt.i)) * 18}
                    cy={18 - Math.max(-1.6, Math.min(1.6, pt.q)) * 9}
                    r="1.8"
                    fill={dist > 0.6 ? '#dc2626' : '#1d5bbf'}
                  />
                );
              })}
            </svg>
          ) : (
            <div className="text-[10px] text-slate-400 my-auto text-center">No I/Q points</div>
          )
        ) : node.kind === 'quantized-output' && sig ? (
          <div className="my-auto text-center space-y-0.5">
            <div className="font-mono text-[11px] font-bold text-indigo-800 tabular-nums">
              {sig.quantizationInfo ? `SQNR ${sig.quantizationInfo.sqnrDb.toFixed(1)} dB` : 'Wire Quantizer'}
            </div>
            {sig.quantizationInfo && (
              <div className="text-[9px] font-mono text-slate-500">
                {sig.quantizationInfo.bits}b · L={sig.quantizationInfo.levels} · Δ={sig.quantizationInfo.stepSize.toFixed(2)}V
              </div>
            )}
          </div>
        ) : node.kind === 'sampled-output' && sig ? (
          <div className="my-auto text-center space-y-0.5">
            <div className="font-mono text-[10px] font-bold text-[#163458]">
              {sig.samplingInfo ? `${(sig.samplingInfo.sampleRateHz / 1000).toFixed(1)} kHz` : 'Live Samples'}
            </div>
            <div className={`text-[9px] font-semibold ${sig.samplingInfo?.isAliased ? 'text-rose-600' : 'text-emerald-700'}`}>
              {sig.samplingInfo ? (sig.samplingInfo.isAliased ? 'Aliasing Risk' : 'Nyquist OK') : 'See output panel'}
            </div>
          </div>
        ) : node.kind === 'audio-output' && sig ? (
          <div className="my-auto text-center text-[10px] font-semibold text-[#1d5bbf]">
            Speaker Ready · Below
          </div>
        ) : (node.kind === 'video-output' || node.kind === 'fft2d-output') && sig ? (
          <div className="my-auto text-center text-[10px] font-semibold text-indigo-700">
            {node.kind === 'video-output' ? 'Live Frame Card' : '2D FFT Card'}
          </div>
        ) : sparklinePath ? (
          <svg viewBox="0 0 100 32" className="w-full h-9 overflow-visible">
            <line x1="0" y1="16" x2="100" y2="16" stroke="#e2e8f0" strokeWidth="0.7" />
            <path d={sparklinePath} fill="none" stroke="#1d5bbf" strokeWidth="1.5" />
          </svg>
        ) : (
          <div className="text-[10px] text-slate-400 my-auto text-center">Ready</div>
        )}

        {/* Footer telemetry / hint */}
        <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono tabular-nums border-t border-slate-100 pt-1">
          <span className="truncate">{def.shortName}</span>
          {stats ? (
            <span className="text-[#163458] font-medium shrink-0">
              {stats.peakV.toFixed(2)}V ·{' '}
              {stats.dominantFreqHz >= 1000
                ? `${(stats.dominantFreqHz / 1000).toFixed(1)}kHz`
                : `${Math.round(stats.dominantFreqHz)}Hz`}
            </span>
          ) : (
            <span className="text-slate-400">Configure</span>
          )}
        </div>
      </div>

      {/* Input Port Terminals */}
      {def.inputs.map((port) => {
        const pt = getNodePortPosition(node, port.id, 'in');
        const relX = pt.x - node.x;
        const relY = pt.y - node.y;
        const isConnected = wires.some((w) => w.toNodeId === node.id && w.toPortId === port.id);
        const isTargetCandidate =
          isDraggingWireFrom &&
          isDraggingWireFrom.direction === 'out' &&
          isDraggingWireFrom.nodeId !== node.id;

        return (
          <button
            key={port.id}
            type="button"
            data-testid={`port-in-${node.id}-${port.id}`}
            title={`Input: ${port.label}${isConnected ? ' (connected)' : ' (unconnected)'}`}
            onMouseDown={(e) => {
              e.stopPropagation();
              onPortPointerDown(e, node.id, port.id, 'in');
            }}
            onMouseUp={(e) => {
              e.stopPropagation();
              onPortPointerUp(e, node.id, port.id, 'in');
            }}
            style={{ left: relX - 7, top: relY - 7 }}
            className={`group absolute w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-transform hover:scale-125 cursor-crosshair ${
              isTargetCandidate
                ? 'border-emerald-600 bg-emerald-100 scale-125'
                : isConnected
                  ? 'border-[#1d5bbf] bg-[#1d5bbf]'
                  : 'border-slate-500 bg-white hover:border-[#1d5bbf]'
            }`}
          >
            <span
              className={`pointer-events-none absolute text-[9px] font-mono font-semibold text-slate-600 bg-white/90 px-1 rounded shadow-xs whitespace-nowrap ${
                pt.side === 'left'
                  ? 'right-4'
                  : pt.side === 'right'
                    ? 'left-4'
                    : pt.side === 'top'
                      ? 'bottom-4'
                      : 'top-4'
              }`}
            >
              {port.label}
            </span>
          </button>
        );
      })}

      {/* Output Port Terminals */}
      {def.outputs.map((port) => {
        const pt = getNodePortPosition(node, port.id, 'out');
        const relX = pt.x - node.x;
        const relY = pt.y - node.y;
        const isConnected = wires.some((w) => w.fromNodeId === node.id && w.fromPortId === port.id);
        const isActiveStart =
          isDraggingWireFrom?.nodeId === node.id &&
          isDraggingWireFrom?.portId === port.id &&
          isDraggingWireFrom?.direction === 'out';

        return (
          <button
            key={port.id}
            type="button"
            data-testid={`port-out-${node.id}-${port.id}`}
            title={`Output: ${port.label} (drag to an input port)`}
            onMouseDown={(e) => {
              e.stopPropagation();
              onPortPointerDown(e, node.id, port.id, 'out');
            }}
            onMouseUp={(e) => {
              e.stopPropagation();
              onPortPointerUp(e, node.id, port.id, 'out');
            }}
            style={{ left: relX - 7, top: relY - 7 }}
            className={`absolute w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-transform hover:scale-125 cursor-crosshair ${
              isActiveStart
                ? 'border-amber-500 bg-amber-400 scale-125'
                : isConnected
                  ? 'border-[#163458] bg-[#163458]'
                  : 'border-[#1d5bbf] bg-white hover:bg-[#edf4ff]'
            }`}
          />
        );
      })}

      {/* Resize Handle */}
      <div
        role="presentation"
        title="Drag corner to resize block"
        onMouseDown={(e) => {
          e.stopPropagation();
          onMouseDownResize(e, node.id);
        }}
        className="absolute right-0.5 bottom-0.5 w-3 h-3 cursor-nwse-resize flex items-end justify-end p-0.5 opacity-50 hover:opacity-100"
      >
        <svg viewBox="0 0 10 10" className="w-2.5 h-2.5 text-slate-400">
          <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </div>
    </div>
  );
};
