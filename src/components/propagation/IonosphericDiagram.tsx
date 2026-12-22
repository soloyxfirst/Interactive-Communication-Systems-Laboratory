import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Info, Pause, Play, RadioTower } from 'lucide-react';
import {
  DEFAULT_IONOSPHERIC_PARAMS,
  computeIonosphericPropagation,
  type IonosphericCondition,
  type IonosphericParams,
  type IonosphericTimeOfDay,
} from '../../dsp/propagation';
import { computeSpectrum } from '../../dsp/fft';
import { downloadSvgAsPng, exportCsvRows } from '../../utils/propagationExport';

interface IonosphericDiagramProps {
  onParamsChange?: (summary: Record<string, string | number>, resultText: string) => void;
  getSvgRef?: (el: SVGSVGElement | null) => void;
}

export const IonosphericDiagram: React.FC<IonosphericDiagramProps> = ({ onParamsChange, getSvgRef }) => {
  const [params, setParams] = useState<IonosphericParams>(DEFAULT_IONOSPHERIC_PARAMS);
  const [animate, setAnimate] = useState(true);
  const [phase, setPhase] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    getSvgRef?.(svgRef.current);
  }, [getSvgRef]);

  useEffect(() => {
    if (!animate) return;
    const id = window.setInterval(() => {
      setPhase((p) => (p + 0.025) % 1);
    }, 65);
    return () => window.clearInterval(id);
  }, [animate]);

  const result = useMemo(() => computeIonosphericPropagation(params), [params]);

  useEffect(() => {
    onParamsChange?.(
      {
        'Carrier Freq': `${params.carrierFreqMHz.toFixed(1)} MHz`,
        'RX Distance': `${params.rxDistanceKm} km`,
        'Virtual Height': `${params.virtualHeightKm} km`,
        Condition: `${params.condition} / ${params.timeOfDay}`,
        MUF: `${result.mufMHz.toFixed(1)} MHz`,
      },
      result.summary
    );
  }, [params, result, onParamsChange]);

  // Synthesize baseband AM preview waveform & spectrum showing propagation delay + attenuation
  const { txWave, rxWave, specPts } = useMemo(() => {
    const n = 256;
    const fs = 1024;
    const tx = new Float64Array(n);
    const rx = new Float64Array(n);
    const time = new Float64Array(n);
    const delaySamples = Math.min(48, Math.round(result.delayMs * 3.5));
    const gain = result.penetrates
      ? 0.08
      : Math.max(0.18, Math.min(1, Math.pow(10, -(result.totalSkywaveLossDb - 102) / 38)));

    for (let i = 0; i < n; i++) {
      const t = i / fs;
      time[i] = t;
      const m = 0.7 * Math.cos(2 * Math.PI * 16 * t);
      tx[i] = (1 + m) * 0.55 * Math.cos(2 * Math.PI * 96 * t);
    }
    for (let i = 0; i < n; i++) {
      rx[i] = i >= delaySamples ? tx[i - delaySamples] * gain : 0;
    }

    const spec = computeSpectrum({
      samples: rx,
      time,
      fs,
      metadata: { id: 'iono_rx', label: 'RX Skywave', equation: '', units: 'V', domainHint: 'passband' },
    });
    const maxMag = Math.max(1e-4, ...Array.from(spec.magnitudesLinear));
    const pts: string[] = [];
    for (let k = 0; k < Math.min(spec.frequencies.length, 64); k++) {
      const x = (k / 63) * 280;
      const y = 70 - (spec.magnitudesLinear[k] / maxMag) * 58;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    return { txWave: tx, rxWave: rx, specPts: pts.join(' ') };
  }, [result]);

  // Curved Earth side-view geometry
  const W = 760;
  const H = 330;
  const cx = W / 2;
  const earthR = 540;
  const earthCenterY = H - 58 + earthR;
  const maxSpanRad = 0.44;
  const halfSpan = Math.min(maxSpanRad, (params.rxDistanceKm / 3800) * 0.42 + 0.08);
  const layerOffsetPx = 56 + ((params.layerHeightKm - 100) / 350) * 85;
  const virtualOffsetPx = 56 + ((params.virtualHeightKm - 100) / 350) * 110;
  const ionoR = earthR + layerOffsetPx;
  const virtR = earthR + virtualOffsetPx;

  const polar = (r: number, ang: number) => ({
    x: cx + r * Math.sin(ang),
    y: earthCenterY - r * Math.cos(ang),
  });

  const txBase = polar(earthR, -halfSpan);
  const txTop = polar(earthR + 12 + Math.min(18, params.txHeightM * 0.12), -halfSpan);
  const rxBase = polar(earthR, halfSpan);
  const apex = polar(virtR, 0);
  const escapePt = polar(earthR + 255, halfSpan * 0.35);

  const skyArcPath = `M ${txTop.x.toFixed(1)} ${txTop.y.toFixed(1)} Q ${apex.x.toFixed(1)} ${apex.y.toFixed(1)} ${rxBase.x.toFixed(1)} ${rxBase.y.toFixed(1)}`;
  const penetratePath = `M ${txTop.x.toFixed(1)} ${txTop.y.toFixed(1)} L ${apex.x.toFixed(1)} ${apex.y.toFixed(1)} L ${escapePt.x.toFixed(1)} ${escapePt.y.toFixed(1)}`;

  // Animated pulse along active path
  const pulsePos = (t: number) => {
    if (result.penetrates) {
      if (t < 0.5) {
        const u = t * 2;
        return { x: txTop.x + (apex.x - txTop.x) * u, y: txTop.y + (apex.y - txTop.y) * u };
      }
      const u = (t - 0.5) * 2;
      return { x: apex.x + (escapePt.x - apex.x) * u, y: apex.y + (escapePt.y - apex.y) * u };
    }
    const mt = 1 - t;
    return {
      x: mt * mt * txTop.x + 2 * mt * t * apex.x + t * t * rxBase.x,
      y: mt * mt * txTop.y + 2 * mt * t * apex.y + t * t * rxBase.y,
    };
  };
  const pulse = pulsePos(phase);

  const groundArcPts = Array.from({ length: 24 }, (_, i) => {
    const a = -halfSpan + (i / 23) * (2 * halfSpan);
    const p = polar(earthR + 3, a);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');

  const ionoBandPath = (r: number) => {
    const left = polar(r, -0.62);
    const right = polar(r, 0.62);
    return `M ${left.x.toFixed(1)} ${left.y.toFixed(1)} A ${r} ${r} 0 0 1 ${right.x.toFixed(1)} ${right.y.toFixed(1)}`;
  };

  const toPolyline = (arr: Float64Array, scaleY = 26) =>
    Array.from(arr)
      .filter((_, i) => i % 2 === 0)
      .map((v, i, src) => `${((i / (src.length - 1)) * 280).toFixed(1)},${(38 - v * scaleY).toFixed(1)}`)
      .join(' ');

  const handleExportCsv = () => {
    exportCsvRows(
      `ionospheric-skywave-${params.carrierFreqMHz}MHz.csv`,
      ['Metric', 'Value', 'Unit'],
      [
        ['Carrier Frequency', params.carrierFreqMHz, 'MHz'],
        ['TX Height', params.txHeightM, 'm'],
        ['RX Ground Distance', params.rxDistanceKm, 'km'],
        ['Virtual Reflection Height', params.virtualHeightKm, 'km'],
        ['Condition / Time', `${params.condition} / ${params.timeOfDay}`, '-'],
        ['Critical Frequency foF2', result.foF2MHz.toFixed(2), 'MHz'],
        ['MUF (Secant Law)', result.mufMHz.toFixed(2), 'MHz'],
        ['Incidence Angle', result.incidenceAngleDeg.toFixed(1), 'deg'],
        ['Slant Distance', result.slantDistanceKm.toFixed(1), 'km'],
        ['Propagation Delay', result.delayMs.toFixed(3), 'ms'],
        ['FSPL (Slant)', result.fsplDb.toFixed(2), 'dB'],
        ['D-Layer Absorption', result.dLayerAbsorptionDb.toFixed(2), 'dB'],
        ['Penetration Loss (Skip)', result.penetrationLossDb.toFixed(2), 'dB'],
        ['Skywave RX Power', result.receivedPowerDbm.toFixed(2), 'dBm'],
        ['Ground Wave RX Power', result.groundWaveRxDbm.toFixed(2), 'dBm'],
        ['Ideal Reflection RX Power', result.idealReflectionRxDbm.toFixed(2), 'dBm'],
      ]
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <RadioTower className="w-4 h-4 text-[#1d5bbf]" />
          <h3 className="text-sm font-bold text-[#163458]">
            Curved-Earth Ionospheric Skywave &amp; Refraction Model
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAnimate((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#163458]"
          >
            {animate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {animate ? 'Pause Wave' : 'Animate'}
          </button>
          <button
            type="button"
            onClick={() => downloadSvgAsPng(svgRef.current, 'ionospheric-skywave.png')}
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

      {/* Explicit simplified model disclaimer */}
      <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px] text-sky-900">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-700" />
        <span>
          <strong>Simplified Ionospheric Model:</strong> Single-hop curved-Earth virtual-height refraction with secant-law
          MUF (<em>f<sub>MUF</sub> = f<sub>oF2</sub> sec θ<sub>i</sub></em>) and 1/<em>f</em>² D-layer absorption. Educational
          approximation rather than full 3D magneto-ionic ray tracing.
        </span>
      </div>

      {/* Animated Curved Earth SVG */}
      <div className="bg-slate-900 border border-slate-300 rounded-lg overflow-hidden">
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block">
          <defs>
            <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={params.timeOfDay === 'day' ? '#0f2f57' : '#091124'} />
              <stop offset="65%" stopColor={params.timeOfDay === 'day' ? '#1d4f82' : '#122140'} />
              <stop offset="100%" stopColor={params.timeOfDay === 'day' ? '#38bdf8' : '#1e3a5f'} stopOpacity="0.45" />
            </linearGradient>
            <linearGradient id="ionoGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a855f7" stopOpacity="0.08" />
              <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.05" />
            </linearGradient>
          </defs>
          <rect x={0} y={0} width={W} height={H} fill="url(#skyGrad)" />

          {/* Ionospheric Layer Band */}
          <path d={ionoBandPath(ionoR)} fill="none" stroke="#38bdf8" strokeOpacity="0.32" strokeWidth="44" />
          <path d={ionoBandPath(virtR)} fill="none" stroke="#facc15" strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray="6 5" />
          <text x={24} y={Math.max(24, apex.y - 14)} fill="#bae6fd" fontSize="11" fontWeight="600">
            Ionosphere (h_layer = {params.layerHeightKm} km, h_virtual = {params.virtualHeightKm} km)
          </text>
          <text x={24} y={Math.max(38, apex.y + 2)} fill="#fde047" fontSize="10" fontFamily="monospace">
            f_oF2 = {result.foF2MHz.toFixed(1)} MHz | MUF = {result.mufMHz.toFixed(1)} MHz | {params.condition.toUpperCase()} {params.timeOfDay.toUpperCase()}
          </text>

          {/* Earth Surface */}
          <circle cx={cx} cy={earthCenterY} r={earthR} fill="#14532d" stroke="#22c55e" strokeWidth="2" />
          <circle cx={cx} cy={earthCenterY} r={earthR - 18} fill="#0f3f22" opacity="0.5" />

          {/* Ground wave arc */}
          <polyline fill="none" stroke="#4ade80" strokeWidth="2" strokeDasharray="4 4" opacity="0.7" points={groundArcPts} />

          {/* Skywave path or penetrating skip-zone path */}
          {result.penetrates ? (
            <>
              <path d={penetratePath} fill="none" stroke="#f87171" strokeWidth="2.8" />
              <text x={escapePt.x + 8} y={Math.max(22, escapePt.y + 10)} fill="#fca5a5" fontSize="11" fontWeight="700">
                SKIP ZONE (f &gt; MUF — escapes)
              </text>
            </>
          ) : (
            <path d={skyArcPath} fill="none" stroke="#38bdf8" strokeWidth="2.8" />
          )}

          {/* Normal / reflection marker */}
          <line
            x1={apex.x}
            y1={apex.y - 22}
            x2={apex.x}
            y2={apex.y + 38}
            stroke="#facc15"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.75"
          />
          <circle cx={apex.x} cy={apex.y} r="4.5" fill={result.penetrates ? '#ef4444' : '#facc15'} />
          <text x={apex.x} y={apex.y + 52} textAnchor="middle" fill="#fef08a" fontSize="10" fontFamily="monospace">
            θ_i = {result.incidenceAngleDeg.toFixed(1)}°
          </text>

          {/* Animated Wavefront Pulse */}
          <circle cx={pulse.x} cy={pulse.y} r="7" fill={result.penetrates ? '#ef4444' : '#38bdf8'} opacity="0.35" />
          <circle cx={pulse.x} cy={pulse.y} r="3.5" fill="#ffffff" />

          {/* TX Tower */}
          <line x1={txBase.x} y1={txBase.y} x2={txTop.x} y2={txTop.y} stroke="#f8fafc" strokeWidth="2.6" />
          <circle cx={txTop.x} cy={txTop.y} r="4" fill="#38bdf8" />
          <text x={txBase.x} y={txBase.y + 16} textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="700">
            TX ({params.txHeightM}m)
          </text>

          {/* RX Tower */}
          <line x1={rxBase.x} y1={rxBase.y} x2={rxBase.x} y2={rxBase.y - 16} stroke="#f8fafc" strokeWidth="2.6" />
          <circle cx={rxBase.x} cy={rxBase.y - 16} r="4" fill={result.penetrates ? '#f87171' : '#4ade80'} />
          <text x={rxBase.x} y={rxBase.y + 16} textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="700">
            RX ({params.rxDistanceKm} km)
          </text>

          {/* Distance label */}
          <text x={cx} y={H - 12} textAnchor="middle" fill="#e2e8f0" fontSize="11" fontFamily="monospace">
            Ground Arc: {params.rxDistanceKm} km | Slant Skywave Path: {result.slantDistanceKm.toFixed(1)} km | Delay: {result.delayMs.toFixed(2)} ms
          </text>
        </svg>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Carrier Freq (f_c)</span>
            <span className="font-mono text-[#163458]">{params.carrierFreqMHz.toFixed(1)} MHz</span>
          </div>
          <input data-testid="iono-freq-slider" type="range" min={2} max={28} step={0.2} value={params.carrierFreqMHz} onChange={(e) => setParams((p) => ({ ...p, carrierFreqMHz: Number(e.target.value) }))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Virtual Height (h_v)</span>
            <span className="font-mono text-[#163458]">{params.virtualHeightKm} km</span>
          </div>
          <input data-testid="iono-height-slider" type="range" min={100} max={450} step={5} value={params.virtualHeightKm} onChange={(e) => setParams((p) => ({ ...p, virtualHeightKm: Number(e.target.value), layerHeightKm: Math.max(90, Number(e.target.value) - 25) }))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">RX Distance</span>
            <span className="font-mono text-[#163458]">{params.rxDistanceKm} km</span>
          </div>
          <input type="range" min={150} max={3200} step={25} value={params.rxDistanceKm} onChange={(e) => setParams((p) => ({ ...p, rxDistanceKm: Number(e.target.value) }))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">TX Height (h_t)</span>
            <span className="font-mono text-[#163458]">{params.txHeightM} m</span>
          </div>
          <input type="range" min={5} max={250} step={5} value={params.txHeightM} onChange={(e) => setParams((p) => ({ ...p, txHeightM: Number(e.target.value) }))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Extra Absorption</span>
            <span className="font-mono text-[#163458]">{params.absorptionDb.toFixed(1)} dB</span>
          </div>
          <input type="range" min={0} max={18} step={0.5} value={params.absorptionDb} onChange={(e) => setParams((p) => ({ ...p, absorptionDb: Number(e.target.value) }))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">TX Power (P_t)</span>
            <span className="font-mono text-[#163458]">{params.txPowerDbm} dBm</span>
          </div>
          <input type="range" min={10} max={60} step={1} value={params.txPowerDbm} onChange={(e) => setParams((p) => ({ ...p, txPowerDbm: Number(e.target.value) }))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-semibold text-slate-700">Ionosphere Condition</span>
          <select
            value={params.condition}
            onChange={(e) => setParams((p) => ({ ...p, condition: e.target.value as IonosphericCondition }))}
            className="px-2 py-1 rounded border border-slate-300 bg-white text-xs"
          >
            <option value="quiet">Quiet</option>
            <option value="moderate">Moderate</option>
            <option value="disturbed">Disturbed (Storm)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-semibold text-slate-700">Time of Day</span>
          <select
            value={params.timeOfDay}
            onChange={(e) => setParams((p) => ({ ...p, timeOfDay: e.target.value as IonosphericTimeOfDay }))}
            className="px-2 py-1 rounded border border-slate-300 bg-white text-xs"
          >
            <option value="day">Daytime (High D-Layer)</option>
            <option value="night">Nighttime (Low D-Layer)</option>
          </select>
        </label>
      </div>

      {/* Measurements Comparison */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">Slant Distance</div>
          <div data-testid="iono-slant-dist" className="text-xs font-bold font-mono text-[#163458]">{result.slantDistanceKm.toFixed(1)} km</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">Delay (τ)</div>
          <div data-testid="iono-delay" className="text-xs font-bold font-mono text-[#163458]">{result.delayMs.toFixed(2)} ms</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">D-Layer Abs.</div>
          <div className="text-xs font-bold font-mono text-amber-700">{result.dLayerAbsorptionDb.toFixed(1)} dB</div>
        </div>
        <div className={`rounded-lg border p-2 ${result.penetrates ? 'border-rose-300 bg-rose-50' : 'border-sky-200 bg-sky-50/70'}`}>
          <div className="text-[10px] text-slate-600">Skywave RX</div>
          <div data-testid="iono-rx-power" className={`text-xs font-bold font-mono ${result.penetrates ? 'text-rose-700' : 'text-[#1d5bbf]'}`}>
            {result.receivedPowerDbm.toFixed(1)} dBm
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">Ground Wave RX</div>
          <div className="text-xs font-bold font-mono text-slate-600">{result.groundWaveRxDbm.toFixed(1)} dBm</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">Ideal Refl. RX</div>
          <div className="text-xs font-bold font-mono text-emerald-700">{result.idealReflectionRxDbm.toFixed(1)} dBm</div>
        </div>
      </div>

      {/* Received Waveform & Spectrum Preview */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-2.5">
          <div className="text-[11px] font-semibold text-[#163458] mb-1">
            Transmitted vs. Skywave Received Waveform (Delay &amp; Loss)
          </div>
          <svg viewBox="0 0 280 76" className="w-full h-20">
            <line x1={0} y1={38} x2={280} y2={38} stroke="#e2e8f0" />
            <polyline fill="none" stroke="#94a3b8" strokeWidth="1.2" points={toPolyline(txWave, 24)} />
            <polyline fill="none" stroke={result.penetrates ? '#ef4444' : '#1d5bbf'} strokeWidth="1.8" points={toPolyline(rxWave, 24)} />
          </svg>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-2.5">
          <div className="text-[11px] font-semibold text-[#163458] mb-1">
            Received Spectrum |R(f)| ({result.penetrates ? 'Skip-Zone Attenuated' : 'Refracted'})
          </div>
          <svg viewBox="0 0 280 76" className="w-full h-20">
            <line x1={0} y1={70} x2={280} y2={70} stroke="#cbd5e1" />
            <polyline fill="none" stroke={result.penetrates ? '#ef4444' : '#059669'} strokeWidth="1.8" points={specPts} />
          </svg>
        </div>
      </div>
    </div>
  );
};
