import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Download, FileSpreadsheet, Info } from 'lucide-react';
import {
  DEFAULT_MULTIPATH_2D_PARAMS,
  computeMultipathFading,
} from '../../dsp/propagation';
import { downloadSvgAsPng, exportCsvRows } from '../../utils/propagationExport';

interface MultipathFadingLabProps {
  onParamsChange?: (summary: Record<string, string | number>, resultText: string) => void;
}

export const MultipathFadingLab: React.FC<MultipathFadingLabProps> = ({ onParamsChange }) => {
  const [freqMHz, setFreqMHz] = useState(900);
  const [rxX, setRxX] = useState(490);
  const [groundRefl, setGroundRefl] = useState(0.75);
  const [maxReflections, setMaxReflections] = useState(2);
  const [kFactorDb, setKFactorDb] = useState(6);
  const [dopplerHz, setDopplerHz] = useState(14);
  const [sweepSpanM, setSweepSpanM] = useState(1.8);
  const sweepSvgRef = useRef<SVGSVGElement>(null);
  const pdfSvgRef = useRef<SVGSVGElement>(null);

  const fading = useMemo(
    () =>
      computeMultipathFading(
        {
          ...DEFAULT_MULTIPATH_2D_PARAMS,
          carrierFreqMHz: freqMHz,
          rx: { x: rxX, y: 24 },
          groundReflectionCoeff: groundRefl,
          maxReflections,
        },
        kFactorDb,
        dopplerHz,
        sweepSpanM,
        77
      ),
    [freqMHz, rxX, groundRefl, maxReflections, kFactorDb, dopplerHz, sweepSpanM]
  );

  useEffect(() => {
    onParamsChange?.(
      {
        'Carrier Freq': `${freqMHz} MHz`,
        'RX Position': `${rxX.toFixed(2)} m`,
        'Rician K-Factor': `${kFactorDb} dB`,
        'Doppler Spread': `${dopplerHz} Hz`,
      },
      `Coherent: ${fading.currentMultipath.coherentGainDb.toFixed(2)} dB (${fading.currentMultipath.interferenceState}), Rayleigh Depth: ${fading.rayleighDepthDb.toFixed(1)} dB, Rician Depth: ${fading.ricianDepthDb.toFixed(1)} dB, τ_rms = ${fading.rmsDelaySpreadNs.toFixed(1)} ns`
    );
  }, [freqMHz, rxX, kFactorDb, dopplerHz, fading, onParamsChange]);

  // Sweep plot coordinates
  const W = 720;
  const H = 200;
  const pad = { l: 50, r: 18, t: 18, b: 32 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  const sweepPowers = fading.sweep.map((p) => p.relativeFadeDb);
  const minF = Math.min(-18, Math.floor(Math.min(...sweepPowers) / 5) * 5);
  const maxF = Math.max(8, Math.ceil(Math.max(...sweepPowers) / 5) * 5);
  const minX = fading.sweep[0]?.rxX ?? rxX - 1;
  const maxX = fading.sweep[fading.sweep.length - 1]?.rxX ?? rxX + 1;

  const sx = (x: number) => pad.l + ((x - minX) / Math.max(0.1, maxX - minX)) * pw;
  const sy = (db: number) => pad.t + ((maxF - db) / Math.max(5, maxF - minF)) * ph;

  const sweepPath = fading.sweep
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.rxX).toFixed(1)} ${sy(p.relativeFadeDb).toFixed(1)}`)
    .join(' ');

  // PDF plot coordinates
  const PW2 = 340;
  const PH2 = 160;
  const maxPdf = Math.max(
    1.2,
    ...fading.distribution.map((d) => Math.max(d.rayleighPdf, d.ricianPdf))
  );
  const pdfPts = (key: 'rayleighPdf' | 'ricianPdf') =>
    fading.distribution
      .map((d) => `${(28 + (d.amplitude / 3.0) * (PW2 - 40)).toFixed(1)},${(PH2 - 22 - (d[key] / maxPdf) * (PH2 - 36)).toFixed(1)}`)
      .join(' ');

  const envPts = (arr: Float64Array) =>
    Array.from(arr)
      .filter((_, i) => i % 2 === 0)
      .map((v, i, src) => {
        const db = 20 * Math.log10(Math.max(0.03, v));
        const y = 20 + ((8 - Math.max(-28, Math.min(8, db))) / 36) * (PH2 - 40);
        return `${(28 + (i / (src.length - 1)) * (PW2 - 40)).toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const handleExportCsv = () => {
    exportCsvRows(
      `multipath-fading-sweep-${freqMHz}MHz.csv`,
      ['RX_X_m', 'CoherentPower_dBm', 'LOSPower_dBm', 'RelativeFade_dB', 'Phase_deg'],
      fading.sweep.map((p) => [
        p.rxX.toFixed(3),
        p.coherentPowerDbm.toFixed(3),
        p.losPowerDbm.toFixed(3),
        p.relativeFadeDb.toFixed(3),
        p.phaseDeg.toFixed(2),
      ])
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#1d5bbf]" />
          <h3 className="text-sm font-bold text-[#163458]">
            Multipath Fading: Deterministic Interference vs. Rayleigh &amp; Rician Models
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => downloadSvgAsPng(sweepSvgRef.current, 'fading-spatial-sweep.png')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#163458]"
          >
            <Download className="w-3.5 h-3.5" />
            Sweep PNG
          </button>
          <button
            type="button"
            onClick={() => downloadSvgAsPng(pdfSvgRef.current, 'rayleigh-rician-pdf.png')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#163458]"
          >
            <Download className="w-3.5 h-3.5" />
            PDF PNG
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

      {/* Clear Distinction Note */}
      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
        <span>
          <strong>Deterministic vs. Statistical Fading:</strong> The top sweep plots exact coherent interference from known
          obstacle geometry as RX moves. Below, <strong>Rayleigh (NLOS, K=0)</strong> and <strong>Rician (LOS + K-factor)</strong>{' '}
          model statistical fading envelopes when dozens of unresolvable scatterers exist.
        </span>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">RX Position (Fine)</span>
            <span className="font-mono text-[#163458]">{rxX.toFixed(2)} m</span>
          </div>
          <input data-testid="fading-rx-slider" type="range" min={485} max={495} step={0.02} value={rxX} onChange={(e) => setRxX(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Carrier Freq (f_c)</span>
            <span className="font-mono text-[#163458]">{freqMHz} MHz</span>
          </div>
          <input type="range" min={300} max={2400} step={50} value={freqMHz} onChange={(e) => setFreqMHz(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Rician K-Factor</span>
            <span className="font-mono text-[#163458]">{kFactorDb} dB</span>
          </div>
          <input data-testid="fading-k-slider" type="range" min={-6} max={20} step={1} value={kFactorDb} onChange={(e) => setKFactorDb(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Reflection |Γ|</span>
            <span className="font-mono text-[#163458]">{groundRefl.toFixed(2)}</span>
          </div>
          <input type="range" min={0.15} max={0.98} step={0.03} value={groundRefl} onChange={(e) => setGroundRefl(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Doppler Spread</span>
            <span className="font-mono text-[#163458]">{dopplerHz} Hz</span>
          </div>
          <input type="range" min={2} max={50} step={2} value={dopplerHz} onChange={(e) => setDopplerHz(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Sweep Span</span>
            <span className="font-mono text-[#163458]">{sweepSpanM.toFixed(1)} m</span>
          </div>
          <input type="range" min={0.6} max={4.0} step={0.2} value={sweepSpanM} onChange={(e) => setSweepSpanM(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Multipath Orders</span>
            <span className="font-mono text-[#163458]">{maxReflections}</span>
          </div>
          <input type="range" min={1} max={2} step={1} value={maxReflections} onChange={(e) => setMaxReflections(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">Current RX Fade</div>
          <div data-testid="fading-current-db" className={`text-sm font-bold font-mono ${fading.currentMultipath.coherentGainDb >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {fading.currentMultipath.coherentGainDb >= 0 ? '+' : ''}{fading.currentMultipath.coherentGainDb.toFixed(2)} dB
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">Coherent P_r</div>
          <div className="text-sm font-bold font-mono text-[#1d5bbf]">{fading.currentMultipath.coherentPowerDbm.toFixed(1)} dBm</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">RMS Delay Spread</div>
          <div className="text-sm font-bold font-mono text-[#163458]">{fading.rmsDelaySpreadNs.toFixed(1)} ns</div>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-2">
          <div className="text-[10px] text-rose-700">Rayleigh Depth</div>
          <div className="text-sm font-bold font-mono text-rose-700">{fading.rayleighDepthDb.toFixed(1)} dB</div>
        </div>
        <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-2">
          <div className="text-[10px] text-sky-800">Rician Depth (K={kFactorDb}dB)</div>
          <div className="text-sm font-bold font-mono text-[#1d5bbf]">{fading.ricianDepthDb.toFixed(1)} dB</div>
        </div>
      </div>

      {/* Deterministic Spatial Sweep Graph */}
      <div className="bg-white border border-slate-200 rounded-lg p-2">
        <div className="text-[11px] font-semibold text-[#163458] px-1 mb-1">
          Deterministic Spatial Interference Sweep (Relative to LOS = 0 dB)
        </div>
        <svg ref={sweepSvgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block">
          <rect width={W} height={H} fill="#ffffff" />
          <line x1={pad.l} y1={sy(0)} x2={W - pad.r} y2={sy(0)} stroke="#94a3b8" strokeDasharray="4 4" />
          <text x={pad.l - 6} y={sy(0) + 3} textAnchor="end" fontSize="9.5" fill="#475569" fontFamily="monospace">0dB</text>
          <path d={sweepPath} fill="none" stroke="#1d5bbf" strokeWidth={2.2} />
          <circle
            cx={sx(rxX)}
            cy={sy(fading.currentMultipath.coherentGainDb)}
            r={5.5}
            fill={fading.currentMultipath.coherentGainDb >= 0 ? '#059669' : '#dc2626'}
            stroke="#ffffff"
            strokeWidth={1.8}
          />
          <text x={pad.l + pw / 2} y={H - 8} textAnchor="middle" fontSize="10.5" fill="#334155" fontWeight="600">
            RX Position x (m) — nulls spaced ≈ λ/2 ({(fading.currentMultipath.wavelengthM / 2).toFixed(3)} m)
          </text>
        </svg>
      </div>

      {/* Statistical Rayleigh vs Rician PDF & Time Envelope */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-2.5">
          <div className="text-[11px] font-semibold text-[#163458] mb-1">
            Envelope Probability Density Functions p(r)
          </div>
          <svg ref={pdfSvgRef} viewBox={`0 0 ${PW2} ${PH2}`} className="w-full h-auto block">
            <line x1={28} y1={PH2 - 22} x2={PW2 - 12} y2={PH2 - 22} stroke="#cbd5e1" />
            <line x1={28} y1={14} x2={28} y2={PH2 - 22} stroke="#cbd5e1" />
            <polyline fill="none" stroke="#dc2626" strokeWidth={2.2} points={pdfPts('rayleighPdf')} />
            <polyline fill="none" stroke="#1d5bbf" strokeWidth={2.2} points={pdfPts('ricianPdf')} />
            <text x={PW2 - 16} y={24} textAnchor="end" fontSize="9.5" fill="#dc2626" fontWeight="700">— Rayleigh (NLOS)</text>
            <text x={PW2 - 16} y={38} textAnchor="end" fontSize="9.5" fill="#1d5bbf" fontWeight="700">— Rician (K={kFactorDb} dB)</text>
            <text x={PW2 / 2} y={PH2 - 6} textAnchor="middle" fontSize="9.5" fill="#475569">Normalized Envelope r</text>
          </svg>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-2.5">
          <div className="text-[11px] font-semibold text-[#163458] mb-1">
            Time-Varying Fading Envelope (dB, Doppler = {dopplerHz} Hz)
          </div>
          <svg viewBox={`0 0 ${PW2} ${PH2}`} className="w-full h-auto block">
            <line x1={28} y1={PH2 - 22} x2={PW2 - 12} y2={PH2 - 22} stroke="#cbd5e1" />
            <line x1={28} y1={20 + (8 / 36) * (PH2 - 40)} x2={PW2 - 12} y2={20 + (8 / 36) * (PH2 - 40)} stroke="#e2e8f0" strokeDasharray="3 3" />
            <polyline fill="none" stroke="#dc2626" strokeWidth={1.6} opacity={0.85} points={envPts(fading.rayleighEnvelope)} />
            <polyline fill="none" stroke="#1d5bbf" strokeWidth={1.9} points={envPts(fading.ricianEnvelope)} />
            <text x={24} y={26} textAnchor="end" fontSize="8.5" fill="#64748b">+8</text>
            <text x={24} y={PH2 - 22} textAnchor="end" fontSize="8.5" fill="#64748b">-28</text>
            <text x={PW2 / 2} y={PH2 - 6} textAnchor="middle" fontSize="9.5" fill="#475569">Time Samples (Normalized RMS = 0 dB)</text>
          </svg>
        </div>
      </div>
    </div>
  );
};
