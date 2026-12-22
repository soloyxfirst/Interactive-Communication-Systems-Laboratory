import React, { useState } from 'react';
import { Maximize2 } from 'lucide-react';
import type { SimulationParams, SimulationResult } from '../dsp/types';

interface ChannelLinkPanelProps {
  params: SimulationParams;
  sim: SimulationResult;
  selectedSignalId?: string;
  isPlayingFlow?: boolean;
  onSelectSignal: (signalId: string) => void;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
}

export const ChannelLinkPanel: React.FC<ChannelLinkPanelProps> = ({
  params,
  sim,
  selectedSignalId,
  isPlayingFlow = false,
  onSelectSignal,
  onUpdateParams,
}) => {
  const { linkBudget } = sim.metrics;
  const [snrUnit, setSnrUnit] = useState<'db' | 'linear'>('db');

  // Build FSPL vs Distance curve points (0.5 km to 50 km)
  const curvePoints = Array.from({ length: 20 }, (_, i) => {
    const rKm = 0.5 + i * 2.6;
    const fHz = Math.max(1e5, params.rfCarrierFreqMHz * 1e6);
    const fspl = 20 * Math.log10((4 * Math.PI * rKm * 1000 * fHz) / 3e8);
    return { rKm, fspl };
  });

  const minLoss = Math.min(...curvePoints.map((p) => p.fspl));
  const maxLoss = Math.max(...curvePoints.map((p) => p.fspl), minLoss + 10);

  const snrLinear = Math.pow(10, sim.metrics.preDetectionSnrDb / 10);

  return (
    <div className="flex flex-col gap-4">
      {/* Top Card: Transmission Channel Model matching Page 3 Top */}
      <section className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[14px] font-bold text-[#13253b]">Transmission Channel Model</h2>
            <span
              data-testid="channel-mode-badge"
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border ${
                params.idealChannelEnabled
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-amber-50 text-amber-800 border-amber-300'
              }`}
            >
              {params.idealChannelEnabled ? 'IDEAL CHANNEL' : 'NON-IDEAL CHANNEL'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateParams({
                  channelMedium: 'wireless-fspl',
                  rfCarrierFreqMHz: 5000,
                  distanceKm: 0.5,
                  txPowerDbm: 2,
                  txAntennaGainDbi: 25,
                  rxAntennaGainDbi: 25,
                  rxSensitivityDbm: -85,
                  cableLengthM: 0,
                  atmosphericLossDb: 0,
                })
              }
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-[#163458] hover:bg-slate-100"
            >
              Preset: Rural 5 GHz
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateParams({
                  channelMedium: 'wireless-fspl',
                  rfCarrierFreqMHz: 100,
                  distanceKm: 50,
                  txPowerDbm: 70,
                  txAntennaGainDbi: 0,
                  rxAntennaGainDbi: 0,
                  rxSensitivityDbm: -95,
                  cableLengthM: 0,
                  atmosphericLossDb: 0,
                })
              }
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-[#163458] hover:bg-slate-100"
            >
              Preset: 10 kW FM Broadcast
            </button>
          </div>
        </div>

        {/* Light Vector Channel Propagation Schematic matching Page 3 Top */}
        <div className="w-full overflow-x-auto bg-[#fafcfe] rounded-lg p-3 border border-slate-200">
          <svg viewBox="0 0 760 195" className="w-full min-w-[580px] h-auto select-none">
            <defs>
              <marker id="ch-arr-navy" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#163458" />
              </marker>
            </defs>

            {/* Transmitter (Tx) Tower */}
            <g transform="translate(150, 26)">
              {/* Wave arcs */}
              <path d="M -26 24 A 34 34 0 0 1 26 24" fill="none" stroke="#163458" strokeWidth="1.8" />
              <path d="M -36 16 A 46 46 0 0 1 36 16" fill="none" stroke="#1d5bbf" strokeWidth="1.4" opacity="0.65" />
              {/* Tower */}
              <circle cx="0" cy="34" r="4" fill="#163458" />
              <line x1="0" y1="38" x2="-16" y2="92" stroke="#163458" strokeWidth="2.2" />
              <line x1="0" y1="38" x2="16" y2="92" stroke="#163458" strokeWidth="2.2" />
              <line x1="-10" y1="68" x2="10" y2="68" stroke="#163458" strokeWidth="1.6" />
              <line x1="-14" y1="84" x2="14" y2="84" stroke="#163458" strokeWidth="1.6" />
              <text x="0" y="114" textAnchor="middle" fill="#13253b" fontSize="11" fontWeight="700">
                Transmitter (Tx)
              </text>
            </g>

            {/* Tx Signal Node */}
            <g
              className="cursor-pointer"
              onClick={() => onSelectSignal('s_tx')}
              role="button"
              tabIndex={0}
              aria-label="Inspect Transmitted Signal s_TX(t)"
            >
              <rect
                x="28"
                y="76"
                width="84"
                height="22"
                rx="6"
                fill={selectedSignalId === 's_tx' ? '#1d5bbf' : '#ffffff'}
                stroke={selectedSignalId === 's_tx' ? '#163458' : '#cbd5e1'}
              />
              <text
                x="70"
                y="90.5"
                textAnchor="middle"
                fill={selectedSignalId === 's_tx' ? '#ffffff' : '#13253b'}
                fontSize="10"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                s_TX(t)
              </text>
              <circle cx="150" cy="87" r="4" fill="#1d5bbf" />
            </g>

            {/* Noise Box & Injection Arrow */}
            <g
              className="cursor-pointer"
              onClick={() => onSelectSignal('n_channel')}
              role="button"
              tabIndex={0}
              aria-label="Inspect Channel Noise n(t)"
            >
              <rect
                x="348"
                y="14"
                width="66"
                height="30"
                rx="6"
                fill={selectedSignalId === 'n_channel' ? '#fff1f2' : '#ffffff'}
                stroke={selectedSignalId === 'n_channel' ? '#e11d48' : '#163458'}
                strokeWidth="1.8"
              />
              <text x="381" y="33" textAnchor="middle" fill="#13253b" fontSize="11.5" fontWeight="700">
                Noise
              </text>
              <rect
                x="424"
                y="18"
                width="64"
                height="22"
                rx="6"
                fill={selectedSignalId === 'n_channel' ? '#e11d48' : '#ffffff'}
                stroke={selectedSignalId === 'n_channel' ? '#be123c' : '#cbd5e1'}
              />
              <text
                x="456"
                y="32.5"
                textAnchor="middle"
                fill={selectedSignalId === 'n_channel' ? '#ffffff' : '#13253b'}
                fontSize="10"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                n(t)
              </text>
              <line
                x1="381"
                y1="44"
                x2="381"
                y2="80"
                stroke={selectedSignalId === 'n_channel' ? '#e11d48' : '#163458'}
                strokeWidth={selectedSignalId === 'n_channel' ? '2.4' : '1.8'}
                markerEnd="url(#ch-arr-navy)"
              />
            </g>

            {/* Channel Horizontal Signal Line */}
            <line
              x1="176"
              y1="87"
              x2="588"
              y2="87"
              stroke={isPlayingFlow || selectedSignalId === 's_attenuated' ? '#1d5bbf' : '#163458'}
              strokeWidth={isPlayingFlow ? '2.8' : '2.2'}
              strokeDasharray={isPlayingFlow ? '8 4' : undefined}
              markerEnd="url(#ch-arr-navy)"
            />
            <text x="381" y="106" textAnchor="middle" fill={params.idealChannelEnabled ? '#047857' : '#475569'} fontSize="10" fontWeight="600">
              {params.idealChannelEnabled
                ? 'Ideal Bypass: r(t) = s_TX(t) · 0 dB Loss · 0 Noise'
                : `Channel Interference / Noise Added (${params.noiseType})`}
            </text>

            {/* Receiver (Rx) Tower */}
            <g transform="translate(614, 26)">
              <path d="M -26 24 A 34 34 0 0 1 26 24" fill="none" stroke="#163458" strokeWidth="1.8" />
              <path d="M -36 16 A 46 46 0 0 1 36 16" fill="none" stroke="#1d5bbf" strokeWidth="1.4" opacity="0.65" />
              <circle cx="0" cy="34" r="4" fill="#163458" />
              <line x1="0" y1="38" x2="-16" y2="92" stroke="#163458" strokeWidth="2.2" />
              <line x1="0" y1="38" x2="16" y2="92" stroke="#163458" strokeWidth="2.2" />
              <line x1="-10" y1="68" x2="10" y2="68" stroke="#163458" strokeWidth="1.6" />
              <line x1="-14" y1="84" x2="14" y2="84" stroke="#163458" strokeWidth="1.6" />
              <text x="0" y="114" textAnchor="middle" fill="#13253b" fontSize="11" fontWeight="700">
                Receiver (Rx)
              </text>
            </g>

            {/* Rx Signal Node */}
            <g
              className="cursor-pointer"
              onClick={() => onSelectSignal('r_received')}
              role="button"
              tabIndex={0}
              aria-label="Inspect Received Signal r(t)"
            >
              <rect
                x="646"
                y="76"
                width="82"
                height="22"
                rx="6"
                fill={selectedSignalId === 'r_received' ? '#1d5bbf' : '#ffffff'}
                stroke={selectedSignalId === 'r_received' ? '#163458' : '#cbd5e1'}
              />
              <text
                x="687"
                y="90.5"
                textAnchor="middle"
                fill={selectedSignalId === 'r_received' ? '#ffffff' : '#13253b'}
                fontSize="10"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                r(t)
              </text>
            </g>

            {/* Distance (d) Dimension Line */}
            <line x1="150" y1="158" x2="614" y2="158" stroke="#64748b" strokeWidth="1.4" />
            <line x1="150" y1="152" x2="150" y2="164" stroke="#64748b" strokeWidth="1.4" />
            <line x1="614" y1="152" x2="614" y2="164" stroke="#64748b" strokeWidth="1.4" />
            <rect x="330" y="148" width="102" height="20" fill="#fafcfe" />
            <text x="381" y="162" textAnchor="middle" fill="#13253b" fontSize="10.5" fontWeight="700">
              {params.channelMedium === 'wireless-fspl'
                ? `Distance (d) · ${params.distanceKm} km`
                : `Cable (L) · ${params.cableLengthM} m`}
            </text>
          </svg>
        </div>
      </section>

      {/* Bottom 2-Card Row matching Page 3 Top: SNR Card + Received Signal Power (Pr) Card */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Card 1: Signal-to-Noise Ratio (SNR) */}
        <section className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-bold text-[#13253b]">Signal-to-Noise Ratio (SNR)</h3>
            <div className="inline-flex rounded-full border border-slate-300 bg-slate-50 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSnrUnit('linear')}
                className={`px-2.5 py-0.5 rounded-full font-semibold transition-colors ${
                  snrUnit === 'linear' ? 'bg-[#163458] text-white' : 'text-slate-600'
                }`}
              >
                Linear
              </button>
              <button
                type="button"
                onClick={() => setSnrUnit('db')}
                className={`px-2.5 py-0.5 rounded-full font-semibold transition-colors ${
                  snrUnit === 'db' ? 'bg-[#163458] text-white' : 'text-slate-600'
                }`}
              >
                dB
              </button>
            </div>
          </div>

          <div className="text-center font-display text-2xl font-extrabold text-[#163458] tabular-nums">
            {params.idealChannelEnabled
              ? 'SNR = ∞ (Ideal)'
              : snrUnit === 'db'
                ? `SNR = ${sim.metrics.preDetectionSnrDb.toFixed(1)} dB`
                : `SNR = ${snrLinear >= 100 ? snrLinear.toFixed(0) : snrLinear.toFixed(1)}`}
          </div>

          {/* Mini Carrier Power vs Noise Floor Spectrum */}
          <svg viewBox="0 0 360 110" className="w-full h-28">
            <line x1="36" y1="10" x2="36" y2="88" stroke="#cbd5e1" />
            <line x1="36" y1="88" x2="345" y2="88" stroke="#cbd5e1" />
            {/* Noise floor baseline + carrier lobe */}
            <path
              d={`M 38 74 L 54 71 L 70 76 L 86 72 L 102 75 L 118 71 L 134 74 L 154 72 L 174 ${Math.max(
                14,
                72 - Math.min(56, Math.max(8, sim.metrics.preDetectionSnrDb * 1.4))
              )} L 194 72 L 214 75 L 234 71 L 254 74 L 274 72 L 294 76 L 314 71 L 340 74`}
              fill="none"
              stroke="#163458"
              strokeWidth="1.6"
            />
            <text x="8" y="20" fontSize="9" fill="#64748b" fontFamily="IBM Plex Mono, monospace">
              200
            </text>
            <text x="12" y="54" fontSize="9" fill="#64748b" fontFamily="IBM Plex Mono, monospace">
              0
            </text>
            <text x="6" y="86" fontSize="9" fill="#64748b" fontFamily="IBM Plex Mono, monospace">
              -100
            </text>
            <text
              x="14"
              y="52"
              transform="rotate(-90 14 52)"
              fontSize="8.5"
              fill="#475569"
              textAnchor="middle"
            >
              Carrier Power
            </text>
            <text x="190" y="104" textAnchor="middle" fontSize="9.5" fill="#475569">
              Noise Floor ({params.noiseType})
            </text>
          </svg>
        </section>

        {/* Card 2: Received Signal Power (Pr) */}
        <section className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-bold text-[#13253b]">Received Signal Power (P_r)</h3>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                linkBudget.isFeasible ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
              }`}
            >
              {linkBudget.isFeasible ? `Margin +${linkBudget.linkMarginDb.toFixed(1)} dB` : 'Below Sensitivity'}
            </span>
          </div>

          <div className="text-center font-display text-2xl font-extrabold text-[#163458] tabular-nums">
            P_r = {linkBudget.receivedPowerDbm.toFixed(1)} dBm
          </div>

          <div className="grid grid-cols-12 gap-2 items-center">
            <div className="col-span-6 text-[11px] text-slate-600 space-y-1.5 font-mono">
              <div>
                <div className="text-slate-500 font-sans">FSPL (Free Space Path Loss)</div>
                <div className="font-bold text-[#13253b]">= {linkBudget.fsplDb.toFixed(1)} dB</div>
              </div>
              <div>
                <div className="text-slate-500 font-sans">Thermal Noise Floor</div>
                <div className="font-bold text-[#13253b]">= {linkBudget.thermalNoiseFloorDbm.toFixed(1)} dBm</div>
              </div>
              <div>
                <div className="text-slate-500 font-sans">Linear Attenuation (α)</div>
                <div className="font-bold text-[#13253b]">= {linkBudget.linearAttenuationAlpha.toFixed(3)}</div>
              </div>
            </div>

            <div className="col-span-6">
              <svg viewBox="0 0 210 110" className="w-full h-24">
                <line x1="28" y1="8" x2="28" y2="86" stroke="#cbd5e1" />
                <line x1="28" y1="86" x2="198" y2="86" stroke="#cbd5e1" />
                <polyline
                  fill="none"
                  stroke="#1d5bbf"
                  strokeWidth="2"
                  points={curvePoints
                    .map((pt, idx) => {
                      const x = 28 + (idx / (curvePoints.length - 1)) * 165;
                      const y = 80 - ((pt.fspl - minLoss) / Math.max(1, maxLoss - minLoss)) * 64;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(' ')}
                />
                <text x="6" y="16" fontSize="8" fill="#64748b" fontFamily="IBM Plex Mono, monospace">
                  {maxLoss.toFixed(0)}
                </text>
                <text x="6" y="84" fontSize="8" fill="#64748b" fontFamily="IBM Plex Mono, monospace">
                  {minLoss.toFixed(0)}
                </text>
                <text x="112" y="102" textAnchor="middle" fontSize="8.5" fill="#475569">
                  Distance (d)
                </text>
              </svg>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
