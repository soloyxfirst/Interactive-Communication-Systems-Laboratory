import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  GitCompare,
  Layers,
  Mountain,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Square,
  StepForward,
  Trash2,
} from 'lucide-react';
import type { IonosphericCondition, IonosphericTimeOfDay } from '../../dsp/propagation';
import type { SimulationParams, SimulationResult } from '../../dsp/types';
import {
  DEFAULT_WIRELESS_ENV_CONFIG,
  ENV_MATERIALS,
  WIRELESS_SCENARIOS,
  computeEnvironmentComparison,
  computeWirelessRxSweep,
  evaluateWirelessEnv,
  type EnvMaterialId,
  type EnvObject2D,
  type MountainShape,
  type WirelessEnvConfig,
  type WirelessEnvMode,
  type WirelessScenarioPreset,
} from '../../dsp/wirelessEnvEngine';
import { BirdEyePropagationCanvas } from './BirdEyePropagationCanvas';
import { SideViewPropagationCanvas } from './SideViewPropagationCanvas';

interface WirelessPropagationWorkspaceProps {
  params: SimulationParams;
  sim: SimulationResult;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
}

function formatDelay(sec: number): string {
  if (sec < 1e-6) return `${(sec * 1e9).toFixed(1)} ns`;
  if (sec < 1e-3) return `${(sec * 1e6).toFixed(2)} µs`;
  return `${(sec * 1e3).toFixed(2)} ms`;
}

function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportSvgSnapshot(svg: SVGSVGElement | null, filename: string) {
  if (!svg) return;
  const serialized = new XMLSerializer().serializeToString(svg);
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = 1800;
    c.height = 1020;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = filename;
      a.click();
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

export const WirelessPropagationWorkspace: React.FC<WirelessPropagationWorkspaceProps> = ({
  params,
  sim,
  onUpdateParams,
}) => {
  const config: WirelessEnvConfig = params.wirelessEnv ?? DEFAULT_WIRELESS_ENV_CONFIG;
  const [viewTab, setViewTab] = useState<'active' | 'compare'>('active');
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(
    config.birdEye.objects[0]?.id ?? null
  );
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState(1.0);
  const [resetToken, setResetToken] = useState(0);
  const [stepToken, setStepToken] = useState(0);
  const [showSweep, setShowSweep] = useState(false);

  const birdEyeSvgRef = useRef<SVGSVGElement | null>(null);
  const sideViewSvgRef = useRef<SVGSVGElement | null>(null);

  const linkOpts = useMemo(
    () => ({
      txPowerDbm: params.txPowerDbm,
      txGainDbi: params.txAntennaGainDbi,
      rxGainDbi: params.rxAntennaGainDbi,
      carrierFreqMHz: params.rfCarrierFreqMHz,
    }),
    [params.txPowerDbm, params.txAntennaGainDbi, params.rxAntennaGainDbi, params.rfCarrierFreqMHz]
  );

  const envResult = useMemo(() => evaluateWirelessEnv(config, linkOpts), [config, linkOpts]);

  const compareRows = useMemo(
    () => (viewTab === 'compare' ? computeEnvironmentComparison(config, linkOpts) : []),
    [viewTab, config, linkOpts]
  );

  const sweepData = useMemo(() => {
    if (config.mode !== 'birds-eye') return [];
    if (!showSweep && config.activeScenarioId !== 'multipath-fading') return [];
    return computeWirelessRxSweep(config.birdEye, linkOpts, 2.2, 60);
  }, [config.mode, config.birdEye, config.activeScenarioId, showSweep, linkOpts]);

  const commitConfig = (next: WirelessEnvConfig, forceModel?: boolean) => {
    const nextPatch: Partial<SimulationParams> = { wirelessEnv: next };
    if (forceModel) {
      nextPatch.idealChannelEnabled = false;
      nextPatch.propagationModel = 'combined';
    }
    onUpdateParams(nextPatch);
  };

  const handleModeSwitch = (mode: WirelessEnvMode) => {
    setViewTab('active');
    commitConfig({ ...config, mode, enabled: true }, true);
  };

  const handleApplyScenario = (sc: WirelessScenarioPreset) => {
    if (sc.id === 'compare-environments') {
      setViewTab('compare');
      return;
    }
    setViewTab('active');
    const nextCfg: WirelessEnvConfig = {
      enabled: true,
      mode: sc.mode,
      activeScenarioId: sc.id,
      birdEye: sc.birdEye ? structuredClone(sc.birdEye) : config.birdEye,
      sideView: sc.sideView ? structuredClone(sc.sideView) : config.sideView,
    };
    setSelectedObjectId(sc.birdEye?.objects[0]?.id ?? null);
    setShowSweep(sc.id === 'multipath-fading');
    onUpdateParams({
      wirelessEnv: nextCfg,
      propagationModel: sc.channelModel,
      idealChannelEnabled: sc.channelModel === 'ideal',
      rfCarrierFreqMHz: sc.carrierFreqMHz ?? params.rfCarrierFreqMHz,
    });
  };

  const handleAddObject = (kind: 'reflective' | 'blocking', shape: 'rect' | 'diamond' = 'rect') => {
    const id = `obj-${Date.now()}-${Math.floor(Math.random() * 100)}`;
    const count = config.birdEye.objects.length + 1;
    const isRef = kind === 'reflective';
    const newObj: EnvObject2D = {
      id,
      kind,
      shape,
      label: isRef ? (shape === 'diamond' ? `Prism ${count}` : `Reflector ${count}`) : `Wall ${count}`,
      x: 34 + (count % 4) * 11,
      y: isRef ? 16 + (count % 3) * 14 : 30 + (count % 2) * 8 - 4,
      width: isRef ? (shape === 'diamond' ? 10 : 16) : 7,
      height: isRef ? (shape === 'diamond' ? 15 : 3) : 20,
      rotationDeg: 0,
      material: isRef ? 'metal' : 'concrete',
      reflectionCoeff: isRef ? 0.94 : 0.48,
      penetrationLossDb: isRef ? 36 : 18,
      freqDependent: true,
    };
    setSelectedObjectId(id);
    commitConfig(
      {
        ...config,
        enabled: true,
        birdEye: { ...config.birdEye, objects: [...config.birdEye.objects, newObj] },
      },
      true
    );
  };

  const handleUpdateObject = (id: string, patch: Partial<EnvObject2D>) => {
    commitConfig(
      {
        ...config,
        enabled: true,
        birdEye: {
          ...config.birdEye,
          objects: config.birdEye.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
        },
      },
      true
    );
  };

  const handleDeleteSelected = () => {
    if (!selectedObjectId) return;
    const nextObjs = config.birdEye.objects.filter((o) => o.id !== selectedObjectId);
    setSelectedObjectId(nextObjs[0]?.id ?? null);
    commitConfig(
      { ...config, enabled: true, birdEye: { ...config.birdEye, objects: nextObjs } },
      true
    );
  };

  const handleDuplicateSelected = () => {
    const src = config.birdEye.objects.find((o) => o.id === selectedObjectId);
    if (!src) return;
    const id = `obj-${Date.now()}`;
    const copy: EnvObject2D = {
      ...src,
      id,
      label: `${src.label} Copy`,
      x: Math.min(config.birdEye.worldWidthM - 10, src.x + 8),
      y: Math.min(config.birdEye.worldHeightM - 10, src.y + 6),
    };
    setSelectedObjectId(id);
    commitConfig(
      { ...config, enabled: true, birdEye: { ...config.birdEye, objects: [...config.birdEye.objects, copy] } },
      true
    );
  };

  const handleExportCsv = () => {
    const header = 'Path,Type,Distance_m,Delay,FSPL_dB,ReflLoss_dB,DiffLoss_dB,PenLoss_dB,TotalLoss_dB,Phase_deg,Obstructed\n';
    const rows = envResult.paths
      .map(
        (p) =>
          `"${p.label}",${p.kind},${p.distanceM.toFixed(2)},${formatDelay(p.delaySec)},${p.fsplDb.toFixed(2)},${p.reflectionLossDb.toFixed(2)},${p.diffractionLossDb.toFixed(2)},${p.penetrationLossDb.toFixed(2)},${p.totalLossDb.toFixed(2)},${((p.phaseRad * 180) / Math.PI).toFixed(1)},${p.obstructed}`
      )
      .join('\n');
    downloadTextFile(`wireless-propagation-${config.mode}.csv`, header + rows);
  };

  const selectedObj = config.birdEye.objects.find((o) => o.id === selectedObjectId) ?? null;

  return (
    <section
      data-testid="wireless-propagation-workspace"
      className="bg-white border border-slate-300/90 rounded-xl shadow-2xs overflow-hidden flex flex-col shrink-0"
    >
      {/* Workspace Header */}
      <div className="bg-[#163458] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-cyan-300" />
          <h2 className="text-sm font-bold tracking-tight">Wireless Propagation Environment</h2>
          <span className="text-[11px] text-sky-200 hidden sm:inline">
            2D Ray, Reflection, Knife-Edge Diffraction &amp; Ionospheric Refraction
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              exportSvgSnapshot(
                config.mode === 'side-view' ? sideViewSvgRef.current : birdEyeSvgRef.current,
                `propagation-${config.mode}.png`
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> PNG
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => {
              commitConfig(structuredClone(DEFAULT_WIRELESS_ENV_CONFIG), true);
              setSelectedObjectId(DEFAULT_WIRELESS_ENV_CONFIG.birdEye.objects[0]?.id ?? null);
              setResetToken((t) => t + 1);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </div>

      {/* Mode Switcher + Animation Controls */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Propagation visualization modes">
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'active' && config.mode === 'birds-eye'}
            data-testid="mode-birdeye-btn"
            onClick={() => handleModeSwitch('birds-eye')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              viewTab === 'active' && config.mode === 'birds-eye'
                ? 'bg-[#1d5bbf] text-white border-[#1d5bbf]'
                : 'bg-white text-[#163458] border-slate-300 hover:bg-[#eef5ff]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> Bird&apos;s-Eye View (2D)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'active' && config.mode === 'side-view'}
            data-testid="mode-sideview-btn"
            onClick={() => handleModeSwitch('side-view')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              viewTab === 'active' && config.mode === 'side-view'
                ? 'bg-[#1d5bbf] text-white border-[#1d5bbf]'
                : 'bg-white text-[#163458] border-slate-300 hover:bg-[#eef5ff]'
            }`}
          >
            <Mountain className="w-3.5 h-3.5" /> Side View (Terrain &amp; Ionosphere)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'compare'}
            data-testid="mode-compare-btn"
            onClick={() => setViewTab('compare')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              viewTab === 'compare'
                ? 'bg-[#1d5bbf] text-white border-[#1d5bbf]'
                : 'bg-white text-[#163458] border-slate-300 hover:bg-[#eef5ff]'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" /> Compare Environments
          </button>
        </div>

        {/* Animation Toolbar */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPlaying(true)}
            title="Start animation"
            aria-label="Start propagation animation"
            className={`p-1.5 rounded border text-xs ${
              isPlaying ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying(false)}
            title="Pause animation"
            aria-label="Pause propagation animation"
            className={`p-1.5 rounded border text-xs ${
              !isPlaying ? 'bg-amber-500 text-white border-amber-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setResetToken((t) => t + 1);
            }}
            title="Stop & rewind"
            aria-label="Stop propagation animation"
            className="p-1.5 rounded border bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
          >
            <Square className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setStepToken((t) => t + 1);
            }}
            title="Step forward"
            aria-label="Step propagation animation forward"
            className="p-1.5 rounded border bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
          >
            <StepForward className="w-3.5 h-3.5" />
          </button>
          <label className="flex items-center gap-1.5 ml-1 text-[11px] text-slate-600">
            <span>Speed</span>
            <input
              type="range"
              min={0.25}
              max={2.5}
              step={0.25}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-16 accent-[#1d5bbf]"
            />
            <span className="font-mono w-7">{speed.toFixed(1)}×</span>
          </label>
        </div>
      </div>

      {/* 8 Interactive Experiment Scenarios Quick Bar */}
      <div className="px-4 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold text-[#163458] mr-1">Scenarios:</span>
        {WIRELESS_SCENARIOS.map((sc) => {
          const active =
            (sc.id === 'compare-environments' && viewTab === 'compare') ||
            (viewTab === 'active' && config.activeScenarioId === sc.id);
          return (
            <button
              key={sc.id}
              type="button"
              data-testid={`scenario-btn-${sc.id}`}
              onClick={() => handleApplyScenario(sc)}
              title={sc.description}
              className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                active
                  ? 'bg-[#eef5ff] text-[#1d5bbf] border-[#1d5bbf]/60 font-semibold'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {sc.number}. {sc.shortTitle}
            </button>
          );
        })}
      </div>

      {/* Main Content Area */}
      <div className="p-4 flex flex-col gap-4">
        {viewTab === 'compare' ? (
          <div data-testid="compare-environments-panel" className="flex flex-col gap-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#163458]">
                  Compare Propagation Environments (Scenario 8)
                </h3>
                <p className="text-xs text-slate-600">
                  Evaluated side-by-side at Pt = {params.txPowerDbm} dBm, f = {params.rfCarrierFreqMHz} MHz (HF skywave at {config.sideView.carrierFreqMHz} MHz). Click any row to load into the live Channel &amp; Receiver.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-[#163458] border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Environment</th>
                    <th className="py-2 px-3 font-semibold">Total Loss</th>
                    <th className="py-2 px-3 font-semibold">Rx Power (P_r)</th>
                    <th className="py-2 px-3 font-semibold">Mean Delay</th>
                    <th className="py-2 px-3 font-semibold">Direct Status</th>
                    <th className="py-2 px-3 font-semibold">Paths</th>
                    <th className="py-2 px-3 font-semibold">Notes</th>
                    <th className="py-2 px-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {compareRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-semibold text-[#163458]">{row.label}</td>
                      <td className="py-2 px-3 font-mono">{row.totalLossDb.toFixed(1)} dB</td>
                      <td className="py-2 px-3 font-mono font-semibold text-[#1d5bbf]">{row.receivedPowerDbm.toFixed(1)} dBm</td>
                      <td className="py-2 px-3 font-mono">{row.delayUs >= 1000 ? `${(row.delayUs / 1000).toFixed(2)} ms` : `${row.delayUs.toFixed(2)} µs`}</td>
                      <td className="py-2 px-3">{row.directStatus}</td>
                      <td className="py-2 px-3 font-mono">{row.pathCount}</td>
                      <td className="py-2 px-3 text-slate-600">{row.notes}</td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateParams({
                              propagationModel: row.model,
                              idealChannelEnabled: row.model === 'ideal',
                              wirelessEnv: {
                                ...config,
                                enabled: true,
                                mode: row.id === 'ionospheric' ? 'side-view' : 'birds-eye',
                              },
                            });
                            setViewTab('active');
                          }}
                          className="px-2.5 py-1 rounded bg-[#1d5bbf] text-white text-[11px] font-semibold hover:bg-[#174a9c]"
                        >
                          Load
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : config.mode === 'birds-eye' ? (
          <>
            {/* Bird's-Eye Object Library Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#163458] mr-1">Add Object:</span>
                <button
                  type="button"
                  data-testid="add-reflective-btn"
                  onClick={() => handleAddObject('reflective', 'rect')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-sky-300 text-[#0e7490] font-semibold hover:bg-sky-50"
                >
                  <Plus className="w-3.5 h-3.5" /> Reflective Plate
                </button>
                <button
                  type="button"
                  onClick={() => handleAddObject('reflective', 'diamond')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-sky-300 text-[#0e7490] font-semibold hover:bg-sky-50"
                >
                  <Plus className="w-3.5 h-3.5" /> Prism
                </button>
                <button
                  type="button"
                  data-testid="add-blocking-btn"
                  onClick={() => handleAddObject('blocking', 'rect')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-400 text-slate-800 font-semibold hover:bg-slate-100"
                >
                  <Plus className="w-3.5 h-3.5" /> Blocking Wall
                </button>
                {selectedObj && (
                  <>
                    <button
                      type="button"
                      onClick={handleDuplicateSelected}
                      title="Duplicate selected object"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                    >
                      <Copy className="w-3.5 h-3.5" /> Duplicate
                    </button>
                    <button
                      type="button"
                      data-testid="delete-object-btn"
                      onClick={handleDeleteSelected}
                      title="Delete selected object"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-rose-200 text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-700">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.birdEye.enableBoundaryReflections}
                    onChange={(e) =>
                      commitConfig(
                        {
                          ...config,
                          birdEye: { ...config.birdEye, enableBoundaryReflections: e.target.checked },
                        },
                        true
                      )
                    }
                    className="accent-[#1d5bbf]"
                  />
                  <span>Boundary Walls</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.birdEye.boundaries[0]?.hasGap ?? true}
                    onChange={(e) =>
                      commitConfig(
                        {
                          ...config,
                          birdEye: {
                            ...config.birdEye,
                            boundaries: config.birdEye.boundaries.map((b) => ({
                              ...b,
                              hasGap: e.target.checked,
                            })),
                          },
                        },
                        true
                      )
                    }
                    className="accent-[#1d5bbf]"
                  />
                  <span>Wall Gaps</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.birdEye.enableDiffraction}
                    onChange={(e) =>
                      commitConfig(
                        { ...config, birdEye: { ...config.birdEye, enableDiffraction: e.target.checked } },
                        true
                      )
                    }
                    className="accent-[#1d5bbf]"
                  />
                  <span>Diffraction</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSweep}
                    onChange={(e) => setShowSweep(e.target.checked)}
                    className="accent-[#1d5bbf]"
                  />
                  <span>Rx Fading Sweep</span>
                </label>
              </div>
            </div>

            {/* Interactive Bird's-Eye Canvas */}
            <BirdEyePropagationCanvas
              scene={config.birdEye}
              envResult={envResult}
              txPowerDbm={params.txPowerDbm}
              txGainDbi={params.txAntennaGainDbi}
              rxGainDbi={params.rxAntennaGainDbi}
              carrierFreqMHz={params.rfCarrierFreqMHz}
              selectedObjectId={selectedObjectId}
              anim={{ isPlaying, speed, resetToken, stepToken }}
              svgRef={birdEyeSvgRef}
              onSelectObject={setSelectedObjectId}
              onMoveTx={(x, y) =>
                commitConfig(
                  { ...config, birdEye: { ...config.birdEye, tx: { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) } } },
                  true
                )
              }
              onMoveRx={(x, y) =>
                commitConfig(
                  { ...config, birdEye: { ...config.birdEye, rx: { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) } } },
                  true
                )
              }
              onUpdateObject={handleUpdateObject}
            />

            {/* Dedicated Object Properties Panel */}
            {selectedObj ? (
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/80 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
                <div className="col-span-2 sm:col-span-4 lg:col-span-6 flex items-center justify-between border-b border-slate-200 pb-1.5">
                  <span className="font-bold text-[#163458]">
                    Selected Object: {selectedObj.label} ({selectedObj.kind === 'reflective' ? 'Reflective' : 'Blocking'})
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Drag on canvas to move · Top handle rotates · Corner handle resizes
                  </span>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-600">Position X (m)</span>
                  <input
                    type="number"
                    min={6}
                    max={94}
                    step={0.5}
                    value={selectedObj.x}
                    onChange={(e) => handleUpdateObject(selectedObj.id, { x: Number(e.target.value) })}
                    className="px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-600">Position Y (m)</span>
                  <input
                    type="number"
                    min={6}
                    max={54}
                    step={0.5}
                    value={selectedObj.y}
                    onChange={(e) => handleUpdateObject(selectedObj.id, { y: Number(e.target.value) })}
                    className="px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-600">Width / Height (m)</span>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={2}
                      max={40}
                      step={0.5}
                      value={selectedObj.width}
                      onChange={(e) => handleUpdateObject(selectedObj.id, { width: Number(e.target.value) })}
                      className="w-1/2 px-1.5 py-1 rounded border border-slate-300 bg-white font-mono"
                    />
                    <input
                      type="number"
                      min={2}
                      max={40}
                      step={0.5}
                      value={selectedObj.height}
                      onChange={(e) => handleUpdateObject(selectedObj.id, { height: Number(e.target.value) })}
                      className="w-1/2 px-1.5 py-1 rounded border border-slate-300 bg-white font-mono"
                    />
                  </div>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-600">Rotation ({selectedObj.rotationDeg}°)</span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={selectedObj.rotationDeg}
                    onChange={(e) => handleUpdateObject(selectedObj.id, { rotationDeg: Number(e.target.value) })}
                    className="mt-1.5 accent-[#1d5bbf]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-600">Material</span>
                  <select
                    value={selectedObj.material}
                    onChange={(e) => {
                      const mat = e.target.value as EnvMaterialId;
                      const spec = ENV_MATERIALS[mat];
                      handleUpdateObject(selectedObj.id, {
                        material: mat,
                        reflectionCoeff: spec.reflectionCoeff,
                        penetrationLossDb: spec.penetrationLossDb,
                      });
                    }}
                    className="px-2 py-1 rounded border border-slate-300 bg-white"
                  >
                    {Object.values(ENV_MATERIALS).map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-600">
                    {selectedObj.kind === 'reflective'
                      ? `Reflection |Γ| (${selectedObj.reflectionCoeff.toFixed(2)})`
                      : `Pen. Loss (${selectedObj.penetrationLossDb.toFixed(0)} dB)`}
                  </span>
                  {selectedObj.kind === 'reflective' ? (
                    <input
                      type="range"
                      min={0.1}
                      max={0.99}
                      step={0.01}
                      value={selectedObj.reflectionCoeff}
                      onChange={(e) => handleUpdateObject(selectedObj.id, { reflectionCoeff: Number(e.target.value) })}
                      className="mt-1.5 accent-[#1d5bbf]"
                    />
                  ) : (
                    <input
                      type="range"
                      min={2}
                      max={45}
                      step={1}
                      value={selectedObj.penetrationLossDb}
                      onChange={(e) => handleUpdateObject(selectedObj.id, { penetrationLossDb: Number(e.target.value) })}
                      className="mt-1.5 accent-[#1d5bbf]"
                    />
                  )}
                </label>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 italic px-1">
                Click any reflective or blocking object on the canvas to inspect, rotate, resize, or change its material properties.
              </div>
            )}

            {/* Multipath Fading Spatial Sweep Plot (Scenario 5 or toggled) */}
            {sweepData.length > 0 && (
              <div className="border border-slate-200 rounded-lg p-3 bg-white">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-[#163458]">
                    Received Power vs. Rx Position Sweep (Sub-Wavelength Multipath Fading)
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">
                    λ = {envResult.wavelengthM.toFixed(2)} m · Δx = 2.2 m
                  </span>
                </div>
                <svg viewBox="0 0 680 120" className="w-full h-28 bg-slate-50 rounded border border-slate-200">
                  {(() => {
                    const pVals = sweepData.map((d) => d.receivedPowerDbm);
                    const minP = Math.min(...pVals) - 2;
                    const maxP = Math.max(...pVals) + 2;
                    const span = Math.max(4, maxP - minP);
                    const x0 = 42;
                    const w = 620;
                    const y0 = 14;
                    const h = 84;
                    const path = sweepData
                      .map((d, i) => {
                        const px = x0 + (i / Math.max(1, sweepData.length - 1)) * w;
                        const py = y0 + (1 - (d.receivedPowerDbm - minP) / span) * h;
                        return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
                      })
                      .join(' ');
                    const losY = y0 + (1 - (sweepData[0].losPowerDbm - minP) / span) * h;
                    return (
                      <>
                        <line x1={x0} y1={losY} x2={x0 + w} y2={losY} stroke="#94a3b8" strokeDasharray="4 3" />
                        <path d={path} fill="none" stroke="#0284c7" strokeWidth="2" />
                        <text x={x0 - 4} y={y0 + 6} textAnchor="end" fontSize="8" fill="#475569">{maxP.toFixed(0)} dBm</text>
                        <text x={x0 - 4} y={y0 + h} textAnchor="end" fontSize="8" fill="#475569">{minP.toFixed(0)} dBm</text>
                        <text x={x0 + w * 0.5} y={113} textAnchor="middle" fontSize="8.5" fill="#334155">
                          Rx X Position ({sweepData[0].rxX.toFixed(2)} m → {sweepData[sweepData.length - 1].rxX.toFixed(2)} m)
                        </text>
                      </>
                    );
                  })()}
                </svg>
              </div>
            )}
          </>
        ) : (
          /* Side-View Terrain & Ionosphere Mode */
          <>
            <SideViewPropagationCanvas
              scene={config.sideView}
              envResult={envResult}
              anim={{ isPlaying, speed, resetToken, stepToken }}
              svgRef={sideViewSvgRef}
              onUpdateMountain={(patch) =>
                commitConfig(
                  {
                    ...config,
                    sideView: { ...config.sideView, mountain: { ...config.sideView.mountain, ...patch } },
                  },
                  true
                )
              }
            />

            {/* Side-View Mountain & Ionosphere Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 flex flex-col gap-2.5">
                <div className="font-bold text-[#163458]">Mountain Obstacle &amp; Terrain Diffraction</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-600">Crest Height ({config.sideView.mountain.heightM} m)</span>
                    <input
                      type="range"
                      min={200}
                      max={6000}
                      step={50}
                      value={config.sideView.mountain.heightM}
                      onChange={(e) =>
                        commitConfig(
                          {
                            ...config,
                            sideView: {
                              ...config.sideView,
                              mountain: { ...config.sideView.mountain, heightM: Number(e.target.value) },
                            },
                          },
                          true
                        )
                      }
                      className="accent-[#1d5bbf]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-600">Position ({Math.round(config.sideView.mountain.x * 100)}%)</span>
                    <input
                      type="range"
                      min={0.22}
                      max={0.78}
                      step={0.01}
                      value={config.sideView.mountain.x}
                      onChange={(e) =>
                        commitConfig(
                          {
                            ...config,
                            sideView: {
                              ...config.sideView,
                              mountain: { ...config.sideView.mountain, x: Number(e.target.value) },
                            },
                          },
                          true
                        )
                      }
                      className="accent-[#1d5bbf]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-600">Width ({config.sideView.mountain.widthKm} km)</span>
                    <input
                      type="range"
                      min={4}
                      max={Math.round(config.sideView.rangeKm * 0.45)}
                      step={2}
                      value={config.sideView.mountain.widthKm}
                      onChange={(e) =>
                        commitConfig(
                          {
                            ...config,
                            sideView: {
                              ...config.sideView,
                              mountain: { ...config.sideView.mountain, widthKm: Number(e.target.value) },
                            },
                          },
                          true
                        )
                      }
                      className="accent-[#1d5bbf]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-600">Shape</span>
                    <select
                      value={config.sideView.mountain.shape}
                      onChange={(e) =>
                        commitConfig(
                          {
                            ...config,
                            sideView: {
                              ...config.sideView,
                              mountain: { ...config.sideView.mountain, shape: e.target.value as MountainShape },
                            },
                          },
                          true
                        )
                      }
                      className="px-2 py-1 rounded border border-slate-300 bg-white"
                    >
                      <option value="peak">Peaked Summit</option>
                      <option value="ridge">Rounded Ridge</option>
                      <option value="plateau">Flat Plateau</option>
                    </select>
                  </label>
                </div>
                <div className="text-[11px] text-slate-600 font-mono">
                  1st Fresnel R₁: {envResult.fresnelFirstZoneRadiusM?.toFixed(1) ?? '—'} m · Clearance: {envResult.fresnelClearanceM?.toFixed(0) ?? '—'} m · ν = {envResult.diffractionNu?.toFixed(2) ?? '—'}
                </div>
              </div>

              <div className="border border-sky-200 rounded-lg p-3 bg-sky-50/50 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#163458]">Ionospheric Layer &amp; Link</span>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#163458] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.sideView.ionoEnabled}
                      onChange={(e) =>
                        commitConfig(
                          { ...config, sideView: { ...config.sideView, ionoEnabled: e.target.checked } },
                          true
                        )
                      }
                      className="accent-[#1d5bbf]"
                    />
                    <span>Active</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-600">HF Freq ({config.sideView.carrierFreqMHz.toFixed(1)} MHz)</span>
                    <input
                      type="range"
                      min={2}
                      max={30}
                      step={0.5}
                      value={config.sideView.carrierFreqMHz}
                      onChange={(e) =>
                        commitConfig(
                          { ...config, sideView: { ...config.sideView, carrierFreqMHz: Number(e.target.value) } },
                          true
                        )
                      }
                      className="accent-[#1d5bbf]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-600">Layer Height ({config.sideView.ionoHeightKm} km)</span>
                    <input
                      type="range"
                      min={110}
                      max={420}
                      step={5}
                      value={config.sideView.ionoHeightKm}
                      onChange={(e) =>
                        commitConfig(
                          { ...config, sideView: { ...config.sideView, ionoHeightKm: Number(e.target.value) } },
                          true
                        )
                      }
                      className="accent-[#1d5bbf]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-600">Condition</span>
                    <select
                      value={config.sideView.ionoCondition}
                      onChange={(e) =>
                        commitConfig(
                          {
                            ...config,
                            sideView: { ...config.sideView, ionoCondition: e.target.value as IonosphericCondition },
                          },
                          true
                        )
                      }
                      className="px-2 py-1 rounded border border-slate-300 bg-white"
                    >
                      <option value="quiet">Quiet (Higher MUF)</option>
                      <option value="moderate">Moderate</option>
                      <option value="disturbed">Disturbed (Storm)</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-600">Time of Day</span>
                    <select
                      value={config.sideView.ionoTimeOfDay}
                      onChange={(e) =>
                        commitConfig(
                          {
                            ...config,
                            sideView: { ...config.sideView, ionoTimeOfDay: e.target.value as IonosphericTimeOfDay },
                          },
                          true
                        )
                      }
                      className="px-2 py-1 rounded border border-slate-300 bg-white"
                    >
                      <option value="day">Daytime</option>
                      <option value="night">Nighttime</option>
                    </select>
                  </label>
                </div>
                <div className="text-[11px] text-slate-600 font-mono">
                  MUF: {envResult.mufMHz?.toFixed(1) ?? '—'} MHz · Status:{' '}
                  <strong className={envResult.ionoPenetrates ? 'text-rose-700' : 'text-emerald-700'}>
                    {config.sideView.ionoEnabled ? (envResult.ionoPenetrates ? 'Penetrates (> MUF)' : 'Refracted') : 'Disabled'}
                  </strong>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Live Propagation Measurement Panel */}
        <div
          data-testid="propagation-measurement-panel"
          className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-3"
        >
          <div><span className="text-slate-500 block">Tx–Rx Distance</span><strong className="font-mono text-[#163458]">{envResult.txRxDistanceM >= 1000 ? `${(envResult.txRxDistanceM / 1000).toFixed(1)} km` : `${envResult.txRxDistanceM.toFixed(1)} m`}</strong></div>
          <div><span className="text-slate-500 block">Carrier Freq / λ</span><strong className="font-mono text-[#163458]">{envResult.carrierFreqMHz.toFixed(1)} MHz · {envResult.wavelengthM.toFixed(2)} m</strong></div>
          <div><span className="text-slate-500 block">FSPL</span><strong className="font-mono text-[#163458]">{envResult.fsplDb.toFixed(1)} dB</strong></div>
          <div><span className="text-slate-500 block">Total Path Loss</span><strong className="font-mono text-rose-700">{envResult.totalPathLossDb.toFixed(1)} dB</strong></div>
          <div><span className="text-slate-500 block">Rx Power (P_r)</span><strong className="font-mono text-[#1d5bbf]">{envResult.receivedPowerDbm.toFixed(1)} dBm</strong></div>
          <div><span className="text-slate-500 block">Direct Status</span><strong className={envResult.directStatus === 'clear' ? 'text-emerald-700' : 'text-amber-700'}>{envResult.directStatus.toUpperCase()}</strong></div>
          <div><span className="text-slate-500 block">Active Paths</span><strong className="font-mono text-[#163458]">{envResult.paths.length}</strong></div>
          <div><span className="text-slate-500 block">Reflection Loss</span><strong className="font-mono text-[#163458]">{envResult.reflectionLossDb.toFixed(1)} dB</strong></div>
          <div><span className="text-slate-500 block">Diffraction Loss</span><strong className="font-mono text-[#163458]">{envResult.diffractionLossDb.toFixed(1)} dB</strong></div>
          <div><span className="text-slate-500 block">Penetration Loss</span><strong className="font-mono text-[#163458]">{envResult.penetrationLossDb.toFixed(1)} dB</strong></div>
          <div><span className="text-slate-500 block">Mean Delay</span><strong className="font-mono text-[#163458]">{formatDelay(envResult.meanDelaySec)}</strong></div>
          <div><span className="text-slate-500 block">Delay Spread</span><strong className="font-mono text-[#163458]">{formatDelay(envResult.rmsDelaySpreadSec)}</strong></div>
          <div><span className="text-slate-500 block">Channel SNR</span><strong className="font-mono text-[#1d5bbf]">{params.idealChannelEnabled ? '∞ dB' : `${sim.metrics.preDetectionSnrDb.toFixed(1)} dB`}</strong></div>
          <div><span className="text-slate-500 block">Active Model</span><strong className="text-[#163458] uppercase">{params.idealChannelEnabled ? 'ideal' : (params.propagationModel ?? 'awgn')}</strong></div>
        </div>

        {/* Dynamic Path Table (shows only paths that actually exist!) */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-[11px] text-left">
            <thead className="bg-slate-100 text-[#163458] border-b border-slate-200">
              <tr>
                <th className="py-1.5 px-2.5 font-semibold">Path</th>
                <th className="py-1.5 px-2.5 font-semibold">Type</th>
                <th className="py-1.5 px-2.5 font-semibold">Distance</th>
                <th className="py-1.5 px-2.5 font-semibold">Delay (τ)</th>
                <th className="py-1.5 px-2.5 font-semibold">Attenuation</th>
                <th className="py-1.5 px-2.5 font-semibold">Phase</th>
                <th className="py-1.5 px-2.5 font-semibold">Angle / ν</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {envResult.paths.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="py-1.5 px-2.5 font-medium text-[#163458]">{p.label}</td>
                  <td className="py-1.5 px-2.5 uppercase text-[10px] font-semibold text-slate-600">{p.kind}</td>
                  <td className="py-1.5 px-2.5 font-mono">{p.distanceM >= 1000 ? `${(p.distanceM / 1000).toFixed(2)} km` : `${p.distanceM.toFixed(2)} m`}</td>
                  <td className="py-1.5 px-2.5 font-mono">{formatDelay(p.delaySec)}</td>
                  <td className="py-1.5 px-2.5 font-mono">{p.totalLossDb.toFixed(1)} dB</td>
                  <td className="py-1.5 px-2.5 font-mono">{((p.phaseRad * 180) / Math.PI).toFixed(0)}°</td>
                  <td className="py-1.5 px-2.5 font-mono text-slate-600">
                    {p.reflectionAngleDeg !== undefined
                      ? `θ = ${p.reflectionAngleDeg.toFixed(1)}°`
                      : p.nu !== undefined
                        ? `ν = ${p.nu.toFixed(2)}`
                        : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-[11px] text-slate-500 leading-snug">
          Educational model note: Combines Friis free-space loss, specular image-method reflections, simplified frequency-dependent dielectric scaling, ITU-R P.526 single knife-edge diffraction, and curved single-hop virtual-height ionospheric refraction. The resulting coherent fractional-delay channel directly processes the live transmitted signal <span className="font-mono">s_TX(t)</span> into the Receiver.
        </p>
      </div>
    </section>
  );
};
