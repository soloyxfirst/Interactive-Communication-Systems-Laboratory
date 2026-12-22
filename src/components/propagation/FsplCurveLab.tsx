import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Radio } from 'lucide-react';
import { buildFsplDistanceCurve, computeFriisPathLoss } from '../../dsp/propagation';
import { downloadSvgAsPng, exportCsvRows } from '../../utils/propagationExport';

interface FsplCurveLabProps {
  onSnapshotReady?: (getPng: () => Promise<string | null>) => void;
  onParamsChange?: (summary: Record<string, string | number>, resultText: string) => void;
}

export const FsplCurveLab: React.FC<FsplCurveLabProps> = ({ onParamsChange }) => {
  const [txPowerDbm, setTxPowerDbm] = useState(20);
  const [freqMHz, setFreqMHz] = useState(900);
  const [txGainDbi, setTxGainDbi] = useState(2);
  const [rxGainDbi, setRxGainDbi] = useState(2);
  const [distanceKm, setDistanceKm] = useState(2.0);
  const [rxSensDbm, setRxSensDbm] = useState(-90);
  const svgRef = useRef<SVGSVGElement>(null);

  const current = useMemo(
    () => computeFriisPathLoss(txPowerDbm, txGainDbi, rxGainDbi, freqMHz * 1e6, distanceKm * 1000),
    [txPowerDbm, txGainDbi, rxGainDbi, freqMHz, distanceKm]
  );

  useEffect(() => {
    onParamsChange?.(
      {
        'TX Power': `${txPowerDbm} dBm`,
        'Carrier Freq': `${freqMHz} MHz`,
        'TX/RX Gain': `${txGainDbi} / ${rxGainDbi} dBi`,
        Distance: `${distanceKm.toFixed(2)} km`,
      },
      `FSPL = ${current.fsplDb.toFixed(2)} dB, Pr = ${current.receivedPowerDbm.toFixed(2)} dBm, λ = ${current.wavelengthM.toFixed(3)} m`
    );
  }, [txPowerDbm, txGainDbi, rxGainDbi, freqMHz, distanceKm, current, onParamsChange]);

  const curve = useMemo(
    () => buildFsplDistanceCurve(txPowerDbm, txGainDbi, rxGainDbi, freqMHz * 1e6, 50, 30000, 65),
    [txPowerDbm, txGainDbi, rxGainDbi, freqMHz]
  );

  // Compare reference at 2.4 GHz if user is at another frequency, or 900 MHz otherwise
  const refFreqMHz = Math.abs(freqMHz - 900) < 100 ? 2400 : 900;
  const refCurve = useMemo(
    () => buildFsplDistanceCurve(txPowerDbm, txGainDbi, rxGainDbi, refFreqMHz * 1e6, 50, 30000, 65),
    [txPowerDbm, txGainDbi, rxGainDbi, refFreqMHz]
  );

  // SVG plot geometry
  const W = 720;
  const H = 290;
  const pad = { l: 58, r: 24, t: 24, b: 44 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  const logMin = Math.log10(50);
  const logMax = Math.log10(30000);
  const allP = [...curve.map((p) => p.receivedPowerDbm), ...refCurve.map((p) => p.receivedPowerDbm), rxSensDbm];
  const minP = Math.floor(Math.min(...allP) / 10) * 10 - 5;
  const maxP = Math.ceil(Math.max(...allP) / 10) * 10 + 5;

  const xOf = (dM: number) => pad.l + ((Math.log10(Math.max(50, dM)) - logMin) / (logMax - logMin)) * pw;
  const yOf = (pDbm: number) => pad.t + ((maxP - pDbm) / Math.max(10, maxP - minP)) * ph;

  const pathMain = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.distanceM).toFixed(1)} ${yOf(p.receivedPowerDbm).toFixed(1)}`)
    .join(' ');
  const pathRef = refCurve
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.distanceM).toFixed(1)} ${yOf(p.receivedPowerDbm).toFixed(1)}`)
    .join(' ');

  const markerX = xOf(distanceKm * 1000);
  const markerY = yOf(current.receivedPowerDbm);
  const marginDb = current.receivedPowerDbm - rxSensDbm;

  const handleExportCsv = () => {
    exportCsvRows(
      `fspl-curve-${freqMHz}MHz.csv`,
      ['Distance_m', 'Distance_km', 'FSPL_dB', 'RxPower_dBm', `Ref_${refFreqMHz}MHz_RxPower_dBm`],
      curve.map((p, idx) => [
        p.distanceM.toFixed(1),
        (p.distanceM / 1000).toFixed(3),
        p.fsplDb.toFixed(3),
        p.receivedPowerDbm.toFixed(3),
        refCurve[idx].receivedPowerDbm.toFixed(3),
      ])
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-[#1d5bbf]" />
          <h3 className="text-sm font-bold text-[#163458]">
            Interactive Friis Transmission &amp; Received Power vs. Distance Curve
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadSvgAsPng(svgRef.current, `fspl-curve-${freqMHz}MHz.png`)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#163458]"
          >
            <Download className="w-3.5 h-3.5" />
            PNG
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#163458]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">TX Power (P_t)</span>
            <span className="font-mono text-[#163458]">{txPowerDbm} dBm</span>
          </div>
          <input type="range" min={0} max={45} step={1} value={txPowerDbm} onChange={(e) => setTxPowerDbm(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Carrier Frequency (f_c)</span>
            <span className="font-mono text-[#163458]">{freqMHz} MHz</span>
          </div>
          <input type="range" min={100} max={5800} step={50} value={freqMHz} onChange={(e) => setFreqMHz(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Distance (d)</span>
            <span className="font-mono text-[#163458]">{distanceKm.toFixed(2)} km</span>
          </div>
          <input type="range" data-testid="fspl-distance-slider" min={0.05} max={30} step={0.05} value={distanceKm} onChange={(e) => setDistanceKm(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">TX Antenna Gain (G_t)</span>
            <span className="font-mono text-[#163458]">{txGainDbi} dBi</span>
          </div>
          <input type="range" min={0} max={30} step={1} value={txGainDbi} onChange={(e) => setTxGainDbi(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">RX Antenna Gain (G_r)</span>
            <span className="font-mono text-[#163458]">{rxGainDbi} dBi</span>
          </div>
          <input type="range" min={0} max={30} step={1} value={rxGainDbi} onChange={(e) => setRxGainDbi(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">RX Sensitivity</span>
            <span className="font-mono text-[#163458]">{rxSensDbm} dBm</span>
          </div>
          <input type="range" min={-120} max={-50} step={1} value={rxSensDbm} onChange={(e) => setRxSensDbm(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
      </div>

      {/* Live Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="text-[11px] text-slate-500">Wavelength (λ)</div>
          <div className="text-sm font-bold font-mono text-[#163458]">{current.wavelengthM.toFixed(3)} m</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="text-[11px] text-slate-500">FSPL (dB)</div>
          <div data-testid="fspl-value-db" className="text-sm font-bold font-mono text-[#1d5bbf]">{current.fsplDb.toFixed(2)} dB</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="text-[11px] text-slate-500">Received Power P_r</div>
          <div data-testid="fspl-rx-power" className="text-sm font-bold font-mono text-emerald-700">{current.receivedPowerDbm.toFixed(2)} dBm</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="text-[11px] text-slate-500">Propagation Delay</div>
          <div data-testid="fspl-delay-us" className="text-sm font-bold font-mono text-[#163458]">
            {(((distanceKm * 1000) / 299792458) * 1e6).toFixed(2)} µs
          </div>
        </div>
        <div className={`rounded-lg border p-2.5 ${marginDb >= 0 ? 'border-emerald-200 bg-emerald-50/70' : 'border-rose-200 bg-rose-50/70'}`}>
          <div className="text-[11px] text-slate-600">Link Margin</div>
          <div className={`text-sm font-bold font-mono ${marginDb >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {marginDb >= 0 ? '+' : ''}{marginDb.toFixed(1)} dB
          </div>
        </div>
      </div>

      {/* SVG Graph */}
      <div className="bg-white border border-slate-200 rounded-lg p-2 overflow-hidden">
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full max-h-[260px] h-auto block">
          <rect x={0} y={0} width={W} height={H} fill="#ffffff" />
          {/* Grid lines */}
          {[50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 30000].map((d) => {
            const x = xOf(d);
            return (
              <g key={d}>
                <line x1={x} y1={pad.t} x2={x} y2={H - pad.b} stroke="#e2e8f0" strokeWidth={1} />
                <text x={x} y={H - pad.b + 16} textAnchor="middle" fontSize="10" fill="#64748b" fontFamily="monospace">
                  {d >= 1000 ? `${d / 1000}k` : `${d}`}
                </text>
              </g>
            );
          })}
          {Array.from({ length: Math.floor((maxP - minP) / 10) + 1 }, (_, i) => minP + i * 10).map((p) => {
            const y = yOf(p);
            if (y < pad.t || y > H - pad.b) return null;
            return (
              <g key={p}>
                <line x1={pad.l} y1={y} x2={W - pad.r} y2={y} stroke="#e2e8f0" strokeWidth={1} />
                <text x={pad.l - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#64748b" fontFamily="monospace">
                  {p}
                </text>
              </g>
            );
          })}

          {/* Sensitivity threshold line */}
          <line
            x1={pad.l}
            y1={yOf(rxSensDbm)}
            x2={W - pad.r}
            y2={yOf(rxSensDbm)}
            stroke="#dc2626"
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
          <text x={W - pad.r - 4} y={yOf(rxSensDbm) - 5} textAnchor="end" fontSize="10" fill="#dc2626" fontWeight="600">
            RX Sensitivity ({rxSensDbm} dBm)
          </text>

          {/* Reference curve */}
          <path d={pathRef} fill="none" stroke="#94a3b8" strokeWidth={2} strokeDasharray="5 4" />
          {/* Main curve */}
          <path d={pathMain} fill="none" stroke="#1d5bbf" strokeWidth={2.8} />

          {/* Active marker */}
          <line x1={markerX} y1={pad.t} x2={markerX} y2={H - pad.b} stroke="#0ea5e9" strokeWidth={1} strokeDasharray="3 3" />
          <circle cx={markerX} cy={markerY} r={6} fill="#163458" stroke="#ffffff" strokeWidth={2} />
          <text
            x={Math.min(W - 140, markerX + 10)}
            y={Math.max(pad.t + 14, markerY - 8)}
            fontSize="11"
            fontWeight="700"
            fill="#163458"
            fontFamily="monospace"
          >
            {distanceKm.toFixed(2)} km: {current.receivedPowerDbm.toFixed(1)} dBm
          </text>

          {/* Axis labels */}
          <text x={pad.l + pw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#334155" fontWeight="600">
            Distance d (meters, logarithmic scale)
          </text>
          <text
            x={16}
            y={pad.t + ph / 2}
            textAnchor="middle"
            fontSize="11"
            fill="#334155"
            fontWeight="600"
            transform={`rotate(-90 16 ${pad.t + ph / 2})`}
          >
            Received Power P_r (dBm)
          </text>

          {/* Legend */}
          <g transform={`translate(${W - 220}, ${pad.t + 8})`}>
            <rect width={190} height={42} rx={6} fill="#f8fafc" stroke="#cbd5e1" />
            <line x1={10} y1={14} x2={34} y2={14} stroke="#1d5bbf" strokeWidth={2.8} />
            <text x={40} y={18} fontSize="10" fill="#1e293b" fontWeight="600">
              Active: {freqMHz} MHz
            </text>
            <line x1={10} y1={30} x2={34} y2={30} stroke="#94a3b8" strokeWidth={2} strokeDasharray="5 4" />
            <text x={40} y={34} fontSize="10" fill="#475569">
              Reference: {refFreqMHz} MHz
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
};
