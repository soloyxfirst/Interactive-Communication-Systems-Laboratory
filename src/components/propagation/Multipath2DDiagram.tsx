import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Download, FileSpreadsheet, Pause, Play, Plus, Trash2 } from 'lucide-react';
import {
  DEFAULT_MULTIPATH_2D_PARAMS,
  SURFACE_MATERIALS,
  computeMultipath2D,
  type Multipath2DParams,
  type Obstacle2D,
  type SurfaceMaterial,
} from '../../dsp/propagation';
import { downloadSvgAsPng, exportCsvRows } from '../../utils/propagationExport';

interface Multipath2DDiagramProps {
  onParamsChange?: (summary: Record<string, string | number>, resultText: string) => void;
  onResultChange?: (params: Multipath2DParams) => void;
}

const WORLD_W = 600;
const WORLD_H = 220;
const SVG_W = 760;
const SVG_H = 310;
const PAD = { l: 42, r: 22, t: 22, b: 36 };
const PW = SVG_W - PAD.l - PAD.r;
const PH = SVG_H - PAD.t - PAD.b;

const toSvgX = (wx: number) => PAD.l + (wx / WORLD_W) * PW;
const toSvgY = (wy: number) => PAD.t + PH - (wy / WORLD_H) * PH;
const fromSvgX = (sx: number) => Math.max(15, Math.min(WORLD_W - 15, ((sx - PAD.l) / PW) * WORLD_W));
const fromSvgY = (sy: number) => Math.max(8, Math.min(WORLD_H - 12, ((PAD.t + PH - sy) / PH) * WORLD_H));

export const Multipath2DDiagram: React.FC<Multipath2DDiagramProps> = ({
  onParamsChange,
  onResultChange,
}) => {
  const [params, setParams] = useState<Multipath2DParams>(DEFAULT_MULTIPATH_2D_PARAMS);
  const [selectedObsId, setSelectedObsId] = useState<string | null>(DEFAULT_MULTIPATH_2D_PARAMS.obstacles[0]?.id ?? null);
  const [dragTarget, setDragTarget] = useState<{ kind: 'tx' | 'rx' | 'obs'; id?: string; offsetX?: number } | null>(null);
  const [animate, setAnimate] = useState(true);
  const [phase, setPhase] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!animate) return;
    const id = window.setInterval(() => {
      setPhase((p) => (p + 0.032) % 1);
    }, 65);
    return () => window.clearInterval(id);
  }, [animate]);

  const result = useMemo(() => computeMultipath2D(params), [params]);

  useEffect(() => {
    onResultChange?.(params);
    onParamsChange?.(
      {
        'Carrier Freq': `${params.carrierFreqMHz} MHz`,
        'TX Pos': `(${params.tx.x.toFixed(0)}m, ${params.tx.y.toFixed(0)}m)`,
        'RX Pos': `(${params.rx.x.toFixed(0)}m, ${params.rx.y.toFixed(0)}m)`,
        Obstacles: params.obstacles.length,
        'Paths Found': result.paths.length,
      },
      `${result.interferenceState.toUpperCase()} (${result.coherentGainDb >= 0 ? '+' : ''}${result.coherentGainDb.toFixed(2)} dB vs LOS), P_r = ${result.coherentPowerDbm.toFixed(1)} dBm, τ_rms = ${result.rmsDelaySpreadNs.toFixed(1)} ns`
    );
  }, [params, result, onParamsChange, onResultChange]);

  const selectedObs = params.obstacles.find((o) => o.id === selectedObsId) ?? null;

  const getSvgCoords = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * SVG_W,
      y: ((e.clientY - rect.top) / rect.height) * SVG_H,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragTarget) return;
    const pt = getSvgCoords(e);
    if (!pt) return;
    const wx = fromSvgX(pt.x);
    const wy = fromSvgY(pt.y);

    if (dragTarget.kind === 'tx') {
      setParams((p) => ({ ...p, tx: { x: Math.round(wx), y: Math.round(wy) } }));
    } else if (dragTarget.kind === 'rx') {
      setParams((p) => ({ ...p, rx: { x: Math.round(wx * 10) / 10, y: Math.round(wy) } }));
    } else if (dragTarget.kind === 'obs' && dragTarget.id) {
      setParams((p) => ({
        ...p,
        obstacles: p.obstacles.map((o) =>
          o.id === dragTarget.id
            ? {
                ...o,
                x: Math.max(20, Math.min(WORLD_W - o.width - 20, Math.round(wx - (dragTarget.offsetX ?? o.width / 2)))),
              }
            : o
        ),
      }));
    }
  };

  const handleAddObstacle = () => {
    const idx = params.obstacles.length + 1;
    const x = Math.min(WORLD_W - 95, Math.max(90, 120 + (idx * 75) % 340));
    const newObs: Obstacle2D = {
      id: `obs-${Date.now()}`,
      label: `Building ${idx}`,
      x,
      y: 0,
      width: 56,
      height: 68 + (idx % 3) * 18,
      reflectionCoeff: 0.72,
      material: idx % 2 === 0 ? 'metal' : 'concrete',
    };
    setParams((p) => ({ ...p, obstacles: [...p.obstacles, newObs] }));
    setSelectedObsId(newObs.id);
  };

  const handleRemoveObstacle = (id: string) => {
    setParams((p) => ({ ...p, obstacles: p.obstacles.filter((o) => o.id !== id) }));
    if (selectedObsId === id) setSelectedObsId(null);
  };

  const handleExportCsv = () => {
    exportCsvRows(
      `multipath-2d-${params.carrierFreqMHz}MHz.csv`,
      ['Path', 'Kind', 'Distance_m', 'Delay_ns', 'Reflection_Coeff', 'PathLoss_dB', 'Phase_deg', 'Obstructed'],
      result.paths.map((p) => [
        p.label,
        p.kind,
        p.distanceM.toFixed(2),
        (p.delaySec * 1e9).toFixed(2),
        p.reflectionCoeff.toFixed(3),
        p.pathLossDb.toFixed(2),
        ((p.phaseRad * 180) / Math.PI).toFixed(1),
        p.obstructed ? 'Yes' : 'No',
      ])
    );
  };

  const pathColor = (kind: string, obstructed?: boolean) => {
    if (obstructed) return '#f87171';
    if (kind === 'direct') return '#059669';
    if (kind === 'ground') return '#d97706';
    if (kind === 'obstacle-2nd') return '#9333ea';
    return '#1d5bbf';
  };

  const pointAlongPolyline = (pts: Array<{ x: number; y: number }>, t: number) => {
    const segLens: number[] = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      segLens.push(len);
      total += len;
    }
    let target = t * total;
    for (let i = 0; i < segLens.length; i++) {
      if (target <= segLens[i] || i === segLens.length - 1) {
        const u = segLens[i] > 1e-6 ? target / segLens[i] : 0;
        return {
          x: pts[i].x + (pts[i + 1].x - pts[i].x) * u,
          y: pts[i].y + (pts[i + 1].y - pts[i].y) * u,
        };
      }
      target -= segLens[i];
    }
    return pts[0];
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[#1d5bbf]" />
          <h3 className="text-sm font-bold text-[#163458]">
            Interactive 2D Multipath Reflection Scene (Drag TX, RX, or Buildings)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="add-obstacle-btn"
            onClick={handleAddObstacle}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Obstacle
          </button>
          <button
            type="button"
            onClick={() => setAnimate((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#163458]"
          >
            {animate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {animate ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => downloadSvgAsPng(svgRef.current, 'multipath-2d.png')}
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

      {/* Interactive 2D SVG */}
      <div className="bg-slate-50 border border-slate-300 rounded-lg overflow-hidden select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto block touch-none"
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDragTarget(null)}
          onPointerLeave={() => setDragTarget(null)}
        >
          {/* Sky background */}
          <rect x={0} y={0} width={SVG_W} height={SVG_H} fill="#f1f5f9" />
          {/* Grid */}
          {[0, 100, 200, 300, 400, 500, 600].map((gx) => (
            <g key={gx}>
              <line x1={toSvgX(gx)} y1={PAD.t} x2={toSvgX(gx)} y2={toSvgY(0)} stroke="#e2e8f0" strokeWidth={1} />
              <text x={toSvgX(gx)} y={toSvgY(0) + 15} textAnchor="middle" fontSize="9.5" fill="#64748b" fontFamily="monospace">
                {gx}m
              </text>
            </g>
          ))}
          {[50, 100, 150, 200].map((gy) => (
            <g key={gy}>
              <line x1={PAD.l} y1={toSvgY(gy)} x2={toSvgX(WORLD_W)} y2={toSvgY(gy)} stroke="#e2e8f0" strokeWidth={1} />
              <text x={PAD.l - 6} y={toSvgY(gy) + 3} textAnchor="end" fontSize="9.5" fill="#64748b" fontFamily="monospace">
                {gy}m
              </text>
            </g>
          ))}

          {/* Ground plane */}
          <rect
            x={PAD.l}
            y={toSvgY(0)}
            width={PW}
            height={SVG_H - toSvgY(0)}
            fill={SURFACE_MATERIALS[params.groundMaterial]?.color ?? '#78350f'}
            opacity="0.22"
          />
          <line x1={PAD.l} y1={toSvgY(0)} x2={toSvgX(WORLD_W)} y2={toSvgY(0)} stroke="#475569" strokeWidth={2.5} />

          {/* Obstacles */}
          {params.obstacles.map((obs) => {
            const x = toSvgX(obs.x);
            const y = toSvgY(obs.y + obs.height);
            const w = (obs.width / WORLD_W) * PW;
            const h = (obs.height / WORLD_H) * PH;
            const isSel = obs.id === selectedObsId;
            return (
              <g
                key={obs.id}
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const pt = getSvgCoords(e as unknown as React.PointerEvent<SVGSVGElement>);
                  const wx = pt ? fromSvgX(pt.x) : obs.x;
                  setSelectedObsId(obs.id);
                  setDragTarget({ kind: 'obs', id: obs.id, offsetX: wx - obs.x });
                }}
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={2}
                  fill={SURFACE_MATERIALS[obs.material]?.color ?? '#64748b'}
                  fillOpacity="0.82"
                  stroke={isSel ? '#f59e0b' : '#0f172a'}
                  strokeWidth={isSel ? 2.5 : 1.2}
                />
                <text x={x + w / 2} y={y + 14} textAnchor="middle" fontSize="9.5" fill="#ffffff" fontWeight="700">
                  {obs.label}
                </text>
                <text x={x + w / 2} y={y + 26} textAnchor="middle" fontSize="8.5" fill="#e2e8f0" fontFamily="monospace">
                  |Γ|={obs.reflectionCoeff.toFixed(2)}
                </text>
              </g>
            );
          })}

          {/* Propagation Paths */}
          {result.paths.map((p) => {
            const svgPts = p.points.map((pt) => ({ x: toSvgX(pt.x), y: toSvgY(pt.y) }));
            const poly = svgPts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
            const color = pathColor(p.kind, p.obstructed);
            const pulsePt = pointAlongPolyline(svgPts, phase);
            return (
              <g key={p.id}>
                <polyline
                  fill="none"
                  stroke={color}
                  strokeWidth={p.kind === 'direct' ? 2.6 : 1.9}
                  strokeDasharray={p.obstructed ? '5 4' : p.kind === 'obstacle-2nd' ? '3 3' : undefined}
                  opacity={p.obstructed ? 0.65 : 0.92}
                  points={poly}
                />
                <circle cx={pulsePt.x} cy={pulsePt.y} r="3.6" fill={color} stroke="#ffffff" strokeWidth="1" />
              </g>
            );
          })}

          {/* TX Handle */}
          <g
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.stopPropagation();
              setDragTarget({ kind: 'tx' });
            }}
          >
            <line x1={toSvgX(params.tx.x)} y1={toSvgY(0)} x2={toSvgX(params.tx.x)} y2={toSvgY(params.tx.y)} stroke="#163458" strokeWidth="2.5" />
            <circle cx={toSvgX(params.tx.x)} cy={toSvgY(params.tx.y)} r="9" fill="#163458" stroke="#ffffff" strokeWidth="2" />
            <text x={toSvgX(params.tx.x)} y={toSvgY(params.tx.y) - 13} textAnchor="middle" fontSize="11" fontWeight="700" fill="#163458">
              TX
            </text>
          </g>

          {/* RX Handle */}
          <g
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.stopPropagation();
              setDragTarget({ kind: 'rx' });
            }}
          >
            <line x1={toSvgX(params.rx.x)} y1={toSvgY(0)} x2={toSvgX(params.rx.x)} y2={toSvgY(params.rx.y)} stroke="#059669" strokeWidth="2.5" />
            <circle cx={toSvgX(params.rx.x)} cy={toSvgY(params.rx.y)} r="9" fill={result.interferenceState === 'destructive' ? '#dc2626' : '#059669'} stroke="#ffffff" strokeWidth="2" />
            <text x={toSvgX(params.rx.x)} y={toSvgY(params.rx.y) - 13} textAnchor="middle" fontSize="11" fontWeight="700" fill="#065f46">
              RX
            </text>
          </g>
        </svg>
      </div>

      {/* Live Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">Paths Detected</div>
          <div data-testid="mp-path-count" className="text-sm font-bold font-mono text-[#163458]">{result.paths.length}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">Coherent P_r</div>
          <div data-testid="mp-rx-power" className="text-sm font-bold font-mono text-[#1d5bbf]">{result.coherentPowerDbm.toFixed(1)} dBm</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">LOS Baseline</div>
          <div className="text-sm font-bold font-mono text-slate-700">{result.losPowerDbm.toFixed(1)} dBm</div>
        </div>
        <div
          className={`rounded-lg border p-2 ${
            result.interferenceState === 'constructive'
              ? 'border-emerald-300 bg-emerald-50/70'
              : result.interferenceState === 'destructive'
                ? 'border-rose-300 bg-rose-50/70'
                : 'border-slate-200 bg-white'
          }`}
        >
          <div className="text-[10px] text-slate-600">Interference</div>
          <div className="text-xs font-bold font-mono uppercase">
            {result.interferenceState} ({result.coherentGainDb >= 0 ? '+' : ''}
            {result.coherentGainDb.toFixed(1)} dB)
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">RMS Delay Spread</div>
          <div className="text-sm font-bold font-mono text-[#163458]">{result.rmsDelaySpreadNs.toFixed(1)} ns</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[10px] text-slate-500">Wavelength (λ)</div>
          <div className="text-sm font-bold font-mono text-[#163458]">{result.wavelengthM.toFixed(3)} m</div>
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
          <label className="flex flex-col gap-1 text-xs">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-700">Carrier Freq (f_c)</span>
              <span className="font-mono text-[#163458]">{params.carrierFreqMHz} MHz</span>
            </div>
            <input type="range" min={100} max={3600} step={25} value={params.carrierFreqMHz} onChange={(e) => setParams((p) => ({ ...p, carrierFreqMHz: Number(e.target.value) }))} className="accent-[#1d5bbf]" />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-700">RX X Position</span>
              <span className="font-mono text-[#163458]">{params.rx.x.toFixed(2)} m</span>
            </div>
            <input data-testid="mp-rx-x-slider" type="range" min={120} max={575} step={0.1} value={params.rx.x} onChange={(e) => setParams((p) => ({ ...p, rx: { ...p.rx, x: Number(e.target.value) } }))} className="accent-[#1d5bbf]" />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-700">Ground Reflection |Γ|</span>
              <span className="font-mono text-[#163458]">{params.groundReflectionCoeff.toFixed(2)}</span>
            </div>
            <input type="range" min={0.1} max={0.98} step={0.02} value={params.groundReflectionCoeff} onChange={(e) => setParams((p) => ({ ...p, groundReflectionCoeff: Number(e.target.value) }))} className="accent-[#1d5bbf]" />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-700">Max Reflections</span>
              <span className="font-mono text-[#163458]">{params.maxReflections}</span>
            </div>
            <input type="range" min={0} max={2} step={1} value={params.maxReflections} onChange={(e) => setParams((p) => ({ ...p, maxReflections: Number(e.target.value) }))} className="accent-[#1d5bbf]" />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-slate-700">Ground Surface</span>
            <select
              value={params.groundMaterial}
              onChange={(e) => {
                const mat = e.target.value as SurfaceMaterial;
                setParams((p) => ({ ...p, groundMaterial: mat, groundReflectionCoeff: SURFACE_MATERIALS[mat].reflectionMag }));
              }}
              className="px-2 py-1 rounded border border-slate-300 bg-white text-xs"
            >
              {Object.entries(SURFACE_MATERIALS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label} (|Γ|={v.reflectionMag})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-700">Env. Attenuation</span>
              <span className="font-mono text-[#163458]">{params.environmentalAttenuationDbPer100m.toFixed(1)} dB/100m</span>
            </div>
            <input type="range" min={0} max={6} step={0.2} value={params.environmentalAttenuationDbPer100m} onChange={(e) => setParams((p) => ({ ...p, environmentalAttenuationDbPer100m: Number(e.target.value) }))} className="accent-[#1d5bbf]" />
          </label>
        </div>

        {/* Selected Obstacle Editor */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#163458]">
              {selectedObs ? `Selected: ${selectedObs.label}` : 'Click any building to edit its properties'}
            </span>
            {selectedObs && (
              <button
                type="button"
                data-testid="remove-obstacle-btn"
                onClick={() => handleRemoveObstacle(selectedObs.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-semibold"
              >
                <Trash2 className="w-3 h-3" />
                Remove
              </button>
            )}
          </div>
          {selectedObs && (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="flex flex-col gap-1">
                <div className="flex justify-between">
                  <span>Height</span>
                  <span className="font-mono">{selectedObs.height} m</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={175}
                  step={2}
                  value={selectedObs.height}
                  onChange={(e) => {
                    const h = Number(e.target.value);
                    setParams((p) => ({
                      ...p,
                      obstacles: p.obstacles.map((o) => (o.id === selectedObs.id ? { ...o, height: h } : o)),
                    }));
                  }}
                  className="accent-[#1d5bbf]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <div className="flex justify-between">
                  <span>Width</span>
                  <span className="font-mono">{selectedObs.width} m</span>
                </div>
                <input
                  type="range"
                  min={24}
                  max={130}
                  step={2}
                  value={selectedObs.width}
                  onChange={(e) => {
                    const w = Number(e.target.value);
                    setParams((p) => ({
                      ...p,
                      obstacles: p.obstacles.map((o) => (o.id === selectedObs.id ? { ...o, width: w } : o)),
                    }));
                  }}
                  className="accent-[#1d5bbf]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <div className="flex justify-between">
                  <span>Reflection |Γ|</span>
                  <span className="font-mono">{selectedObs.reflectionCoeff.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.98}
                  step={0.02}
                  value={selectedObs.reflectionCoeff}
                  onChange={(e) => {
                    const r = Number(e.target.value);
                    setParams((p) => ({
                      ...p,
                      obstacles: p.obstacles.map((o) => (o.id === selectedObs.id ? { ...o, reflectionCoeff: r } : o)),
                    }));
                  }}
                  className="accent-[#1d5bbf]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span>Surface Material</span>
                <select
                  value={selectedObs.material}
                  onChange={(e) => {
                    const mat = e.target.value as SurfaceMaterial;
                    setParams((p) => ({
                      ...p,
                      obstacles: p.obstacles.map((o) =>
                        o.id === selectedObs.id
                          ? { ...o, material: mat, reflectionCoeff: SURFACE_MATERIALS[mat].reflectionMag }
                          : o
                      ),
                    }));
                  }}
                  className="px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                >
                  {Object.entries(SURFACE_MATERIALS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Per-Path Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-3 py-1.5 font-semibold">Ray Path</th>
              <th className="px-2 py-1.5 font-semibold">Distance</th>
              <th className="px-2 py-1.5 font-semibold">Delay (τ)</th>
              <th className="px-2 py-1.5 font-semibold">|Γ|</th>
              <th className="px-2 py-1.5 font-semibold">Path Loss</th>
              <th className="px-2 py-1.5 font-semibold">Phase (φ)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-mono">
            {result.paths.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="px-3 py-1.5 font-sans font-medium text-slate-800 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: pathColor(p.kind, p.obstructed) }} />
                  {p.label}
                </td>
                <td className="px-2 py-1.5">{p.distanceM.toFixed(2)} m</td>
                <td className="px-2 py-1.5">{(p.delaySec * 1e9).toFixed(1)} ns</td>
                <td className="px-2 py-1.5">{p.reflectionCoeff.toFixed(2)}</td>
                <td className="px-2 py-1.5">{p.pathLossDb.toFixed(1)} dB</td>
                <td className="px-2 py-1.5">{((p.phaseRad * 180) / Math.PI).toFixed(1)}°</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
