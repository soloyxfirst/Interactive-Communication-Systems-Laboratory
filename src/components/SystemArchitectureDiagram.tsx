import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SYSTEM_BLOCKS } from '../data/systemBlocks';
import type { SignalConnection, SimulationParams, SystemBlockId } from '../dsp/types';

interface SystemArchitectureDiagramProps {
  selectedBlock: SystemBlockId;
  selectedConnectionId: string;
  connections: SignalConnection[];
  params?: SimulationParams;
  highlightedBlock?: SystemBlockId | null;
  isPlayingFlow?: boolean;
  onSelectBlock: (id: SystemBlockId) => void;
  onSelectConnection: (connectionId: string, signalId: string) => void;
}

interface NodePos {
  id: SystemBlockId;
  x: number;
  y: number;
  w: number;
  h: number;
}

const NODE_LAYOUT: NodePos[] = [
  { id: 'info-source', x: 18, y: 24, w: 122, h: 58 },
  { id: 'input-transducer', x: 176, y: 24, w: 128, h: 58 },
  { id: 'input-processing', x: 340, y: 24, w: 132, h: 58 },
  { id: 'modulator', x: 508, y: 24, w: 126, h: 58 },
  { id: 'transmitter', x: 670, y: 24, w: 126, h: 58 },
  { id: 'channel', x: 832, y: 24, w: 132, h: 58 },
  { id: 'noise-generator', x: 832, y: 146, w: 132, h: 54 },
  { id: 'receiver', x: 670, y: 266, w: 126, h: 58 },
  { id: 'demodulator', x: 508, y: 266, w: 126, h: 58 },
  { id: 'output-processing', x: 340, y: 266, w: 132, h: 58 },
  { id: 'destination', x: 176, y: 266, w: 128, h: 58 },
];

interface WireDef {
  connId: string;
  signalId: string;
  label: string;
  path: string;
  labelX: number;
  labelY: number;
}

const WIRES: WireDef[] = [
  { connId: 'conn-source-transducer', signalId: 'm_raw', label: 'm(t)', path: 'M 140 53 L 176 53', labelX: 158, labelY: 42 },
  { connId: 'conn-transducer-proc', signalId: 'm_raw', label: 'm(t)', path: 'M 304 53 L 340 53', labelX: 322, labelY: 42 },
  { connId: 'conn-proc-mod', signalId: 'm_processed', label: 'm_p(t)', path: 'M 472 53 L 508 53', labelX: 490, labelY: 42 },
  { connId: 'conn-mod-tx', signalId: 's_mod', label: 's(t)', path: 'M 634 53 L 670 53', labelX: 652, labelY: 42 },
  { connId: 'conn-tx-channel', signalId: 's_tx', label: 's_TX(t)', path: 'M 796 53 L 832 53', labelX: 814, labelY: 42 },
  { connId: 'conn-noise-channel', signalId: 'n_channel', label: 'n(t)', path: 'M 898 146 L 898 82', labelX: 918, labelY: 116 },
  { connId: 'conn-channel-rx', signalId: 'r_received', label: 'r(t)', path: 'M 898 82 L 898 295 L 796 295', labelX: 846, labelY: 282 },
  { connId: 'conn-rx-demod', signalId: 'rx_rf_amp', label: 'r_RF(t)', path: 'M 670 295 L 634 295', labelX: 652, labelY: 282 },
  { connId: 'conn-demod-outproc', signalId: 'm_recovered', label: 'm̂(t)', path: 'M 508 295 L 472 295', labelX: 490, labelY: 282 },
  { connId: 'conn-outproc-dest', signalId: 'y_dest', label: 'y(t)', path: 'M 340 295 L 304 295', labelX: 322, labelY: 282 },
];

export const SystemArchitectureDiagram: React.FC<SystemArchitectureDiagramProps> = ({
  selectedBlock,
  selectedConnectionId,
  connections,
  params,
  highlightedBlock,
  isPlayingFlow = false,
  onSelectBlock,
  onSelectConnection,
}) => {
  const currentIdx = SYSTEM_BLOCKS.findIndex((b) => b.id === selectedBlock);
  const currentBlockSpec = SYSTEM_BLOCKS[currentIdx] ?? SYSTEM_BLOCKS[0];

  const getLiveBadge = (id: SystemBlockId): string | null => {
    if (!params) return null;
    switch (id) {
      case 'info-source':
        return `${params.messageAmplitude.toFixed(1)}V · ${params.messageFrequency}Hz`;
      case 'modulator':
        return `${params.modulationType} · fc=${params.carrierFrequency}Hz`;
      case 'transmitter':
        return `${params.powerAmpClass} +${params.powerAmpGainDb}dB`;
      case 'channel':
        return `${params.channelMedium === 'wireless-fspl' ? `${params.distanceKm}km` : `${params.cableLengthM}m`}`;
      case 'noise-generator':
        return params.noiseEnabled ? `${params.snrDb.toFixed(1)} dB SNR` : 'Noise Off';
      case 'demodulator':
        return `LPF ${params.lpfCutoffHz}Hz`;
      default:
        return null;
    }
  };

  const handlePrev = () => {
    const prevIdx = (currentIdx - 1 + SYSTEM_BLOCKS.length) % SYSTEM_BLOCKS.length;
    onSelectBlock(SYSTEM_BLOCKS[prevIdx].id);
  };

  const handleNext = () => {
    const nextIdx = (currentIdx + 1) % SYSTEM_BLOCKS.length;
    onSelectBlock(SYSTEM_BLOCKS[nextIdx].id);
  };

  return (
    <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3">
      {/* Breadcrumb & Forward/Backward Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-bold text-[#13253b]">Architecture Position:</span>
          {SYSTEM_BLOCKS.map((blk, idx) => {
            const active = blk.id === selectedBlock;
            return (
              <React.Fragment key={blk.id}>
                <button
                  type="button"
                  onClick={() => onSelectBlock(blk.id)}
                  className={`px-2 py-0.5 rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#163458] text-white font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#163458]'
                  }`}
                >
                  {blk.order}. {blk.shortTitle}
                </button>
                {idx < SYSTEM_BLOCKS.length - 1 && (
                  <span className="text-slate-300" aria-hidden="true">→</span>
                )}
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handlePrev}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-[#163458] hover:bg-slate-50"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev Block</span>
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-[#163458] hover:bg-slate-50"
          >
            <span>Next Block</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive 11-Block Engineering Schematic (Light AAU Theme) */}
      <div className="w-full overflow-x-auto bg-[#fafcfe] rounded-lg p-3 border border-slate-200">
        <svg
          viewBox="0 0 984 348"
          className="w-full min-w-[780px] h-auto select-none"
          role="img"
          aria-label="11-Block Communication System Schematic"
        >
          <defs>
            <marker id="arrow-navy" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#163458" />
            </marker>
            <marker id="arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d5bbf" />
            </marker>
          </defs>

          {/* Subtle engineering grid */}
          <pattern id="lab-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(22,52,88,0.05)" strokeWidth="1" />
          </pattern>
          <rect width="984" height="348" fill="url(#lab-grid)" />

          {/* Signal Flow Direction Labels */}
          <text x="18" y="14" fill="#475569" fontSize="10" fontWeight="600" fontFamily="IBM Plex Mono, monospace">
            TRANSMIT &amp; CHANNEL PATH (Click any block or signal wire to inspect)
          </text>
          <text x="18" y="340" fill="#475569" fontSize="10" fontWeight="600" fontFamily="IBM Plex Mono, monospace">
            RECEIVE &amp; RECOVERY PATH (Active Stage: {currentBlockSpec.order}. {currentBlockSpec.title})
          </text>

          {/* Clickable Signal Wires */}
          {WIRES.map((wire) => {
            const isSelected = wire.connId === selectedConnectionId;
            return (
              <g
                key={wire.connId}
                className="cursor-pointer group"
                onClick={() => onSelectConnection(wire.connId, wire.signalId)}
                role="button"
                tabIndex={0}
                aria-label={`Inspect signal connection ${wire.label}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectConnection(wire.connId, wire.signalId);
                  }
                }}
              >
                <path d={wire.path} fill="none" stroke="transparent" strokeWidth="16" />
                <path
                  d={wire.path}
                  fill="none"
                  stroke={isSelected ? '#1d5bbf' : '#163458'}
                  strokeWidth={isSelected ? '3' : '1.8'}
                  strokeDasharray={isSelected && isPlayingFlow ? '8 4' : undefined}
                  markerEnd={isSelected ? 'url(#arrow-active)' : 'url(#arrow-navy)'}
                />
                <rect
                  x={wire.labelX - 22}
                  y={wire.labelY - 10}
                  width="44"
                  height="16"
                  rx="4"
                  fill={isSelected ? '#1d5bbf' : '#ffffff'}
                  stroke={isSelected ? '#1d5bbf' : '#cbd5e1'}
                  strokeWidth="1"
                />
                <text
                  x={wire.labelX}
                  y={wire.labelY + 1}
                  textAnchor="middle"
                  fill={isSelected ? '#ffffff' : '#163458'}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {wire.label}
                </text>
              </g>
            );
          })}

          {/* Clickable System Blocks */}
          {NODE_LAYOUT.map((pos) => {
            const spec = SYSTEM_BLOCKS.find((b) => b.id === pos.id)!;
            const isSelected = selectedBlock === pos.id;
            const isStudyHighlighted = highlightedBlock === pos.id;
            const isNoise = pos.id === 'noise-generator';
            const isDest = pos.id === 'destination';

            const strokeColor = isSelected
              ? '#1d5bbf'
              : isStudyHighlighted
                ? '#059669'
                : isNoise
                  ? '#e11d48'
                  : isDest
                    ? '#0f766e'
                    : '#163458';

            return (
              <g
                key={pos.id}
                className="cursor-pointer"
                onClick={() => onSelectBlock(pos.id)}
                role="button"
                tabIndex={0}
                aria-label={`Select block ${spec.title}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectBlock(pos.id);
                  }
                }}
              >
                <rect
                  x={pos.x}
                  y={pos.y}
                  width={pos.w}
                  height={pos.h}
                  rx="8"
                  fill={isSelected ? '#eef5ff' : isNoise ? '#fff1f2' : '#ffffff'}
                  stroke={strokeColor}
                  strokeWidth={isSelected || isStudyHighlighted ? '2.5' : '1.7'}
                />
                <text
                  x={pos.x + 8}
                  y={pos.y + 16}
                  fill="#64748b"
                  fontSize="9"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {String(spec.order).padStart(2, '0')}
                </text>
                <text
                  x={pos.x + pos.w / 2}
                  y={pos.y + 33}
                  textAnchor="middle"
                  fill="#13253b"
                  fontSize="11.5"
                  fontWeight="700"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {spec.shortTitle}
                </text>
                <text
                  x={pos.x + pos.w / 2}
                  y={pos.y + 48}
                  textAnchor="middle"
                  fill={isSelected ? '#1d5bbf' : isNoise ? '#be123c' : '#475569'}
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {getLiveBadge(pos.id) ?? (isSelected ? 'Selected' : 'Inspect')}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Quick Connection Strip */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-slate-500 mr-1 font-medium">Signal Probes:</span>
        {connections.map((conn) => {
          const active = conn.id === selectedConnectionId;
          return (
            <button
              key={conn.id}
              type="button"
              onClick={() => onSelectConnection(conn.id, conn.signal.metadata.id)}
              className={`px-2 py-1 rounded border font-mono text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-orange-500 bg-orange-50 text-orange-900 font-semibold'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {conn.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
