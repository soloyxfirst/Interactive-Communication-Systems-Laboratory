import React, { useCallback, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
} from 'lucide-react';
import { ModulatorSchematic, type SelectedCircuitNode } from '../components/ModulatorSchematic';
import { SliderRow } from '../components/ParameterPanel';
import { SignalFlowPlayer } from '../components/SignalFlowPlayer';
import { FrequencyDomainPlot } from '../components/charts/FrequencyDomainPlot';
import { PhasorDomainPlot } from '../components/charts/PhasorDomainPlot';
import { TimeDomainPlot } from '../components/charts/TimeDomainPlot';
import { WaterfallPlot } from '../components/charts/WaterfallPlot';
import { computeFmBesselSpectrum } from '../dsp/bessel';
import type {
  ModulationType,
  ModulatorArchitecture,
  PowerAmpClass,
  SimulationParams,
  SimulationResult,
} from '../dsp/types';
import { getSignalFlowStages, type SignalFlowStage } from '../utils/signalFlowStages';

interface ModulationLabViewProps {
  sim: SimulationResult;
  params: SimulationParams;
  selectedSignalId: string;
  onSelectSignal: (signalId: string) => void;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
  onResetParams: () => void;
}

interface ModGroupOption {
  type: ModulationType;
  label: string;
  category: 'analog' | 'digital';
  defaultArch: ModulatorArchitecture;
  archs: Array<{ id: ModulatorArchitecture; label: string }>;
}

const MOD_OPTIONS: ModGroupOption[] = [
  {
    type: 'AM',
    label: 'Conventional AM',
    category: 'analog',
    defaultArch: 'am-square-law',
    archs: [
      { id: 'am-standard', label: 'Standard Envelope' },
      { id: 'am-square-law', label: 'Square-Law' },
      { id: 'am-switching', label: 'Switching' },
    ],
  },
  {
    type: 'DSB-SC',
    label: 'DSB-SC',
    category: 'analog',
    defaultArch: 'dsb-balanced',
    archs: [
      { id: 'dsb-balanced', label: 'Balanced (M1/M2)' },
      { id: 'dsb-ring', label: 'Ring Modulator' },
      { id: 'dsb-nonlinear', label: 'Non-Linear' },
    ],
  },
  {
    type: 'DSB-LC',
    label: 'DSB-LC',
    category: 'analog',
    defaultArch: 'dsb-lc-standard',
    archs: [{ id: 'dsb-lc-standard', label: 'Large-Carrier DSB' }],
  },
  {
    type: 'SSB',
    label: 'SSB',
    category: 'analog',
    defaultArch: 'ssb-hartley',
    archs: [
      { id: 'ssb-filter', label: 'Filter Method' },
      { id: 'ssb-hartley', label: 'Phase Shift (Hartley)' },
      { id: 'ssb-weaver', label: 'Weaver' },
    ],
  },
  {
    type: 'VSB',
    label: 'VSB',
    category: 'analog',
    defaultArch: 'vsb-shaping',
    archs: [{ id: 'vsb-shaping', label: 'VSB Shaping Filter' }],
  },
  {
    type: 'FM',
    label: 'FM',
    category: 'analog',
    defaultArch: 'fm-direct',
    archs: [
      { id: 'fm-direct', label: 'Direct FM' },
      { id: 'fm-armstrong', label: 'Armstrong Indirect' },
    ],
  },
  {
    type: 'PM',
    label: 'PM',
    category: 'analog',
    defaultArch: 'pm-direct',
    archs: [
      { id: 'pm-direct', label: 'Direct PM' },
      { id: 'pm-armstrong', label: 'Armstrong Indirect' },
    ],
  },
  {
    type: 'ASK',
    label: 'ASK',
    category: 'digital',
    defaultArch: 'digital-ask',
    archs: [{ id: 'digital-ask', label: 'Binary ASK' }],
  },
  {
    type: 'FSK',
    label: 'FSK',
    category: 'digital',
    defaultArch: 'digital-fsk',
    archs: [{ id: 'digital-fsk', label: 'Binary FSK' }],
  },
  {
    type: 'BPSK',
    label: 'BPSK',
    category: 'digital',
    defaultArch: 'digital-bpsk',
    archs: [{ id: 'digital-bpsk', label: 'Binary PSK' }],
  },
  {
    type: 'DPSK',
    label: 'DPSK',
    category: 'digital',
    defaultArch: 'digital-dpsk',
    archs: [{ id: 'digital-dpsk', label: 'Differential PSK' }],
  },
  {
    type: 'QPSK',
    label: 'QPSK',
    category: 'digital',
    defaultArch: 'digital-qpsk',
    archs: [{ id: 'digital-qpsk', label: 'Quadrature PSK' }],
  },
  {
    type: 'QAM',
    label: '16-QAM',
    category: 'digital',
    defaultArch: 'digital-qam',
    archs: [{ id: 'digital-qam', label: '16-QAM Constellation' }],
  },
];

export const ModulationLabView: React.FC<ModulationLabViewProps> = ({
  sim,
  params,
  selectedSignalId,
  onSelectSignal,
  onUpdateParams,
  onResetParams,
}) => {
  const activeSignal = sim.signals[selectedSignalId] ?? sim.signals.s_mod;
  const [expandedPlot, setExpandedPlot] = useState<'none' | 'time' | 'frequency' | 'phasor' | 'waterfall'>('none');
  const [isInputMenuCollapsed, setIsInputMenuCollapsed] = useState(false);
  const [selectedCircuitNode, setSelectedCircuitNode] = useState<SelectedCircuitNode | null>(null);
  const [isPlayingFlow, setIsPlayingFlow] = useState(false);

  const normalizedModType: ModulationType =
    params.modulationType === 'PSK' ? 'QPSK' : params.modulationType;

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    AM: true,
    'DSB-SC': true,
    'DSB-LC': false,
    SSB: false,
    VSB: false,
    FM: false,
    PM: false,
    ASK: false,
    FSK: false,
    BPSK: false,
    DPSK: false,
    QPSK: false,
    QAM: false,
  });

  const modStages = useMemo(
    () => getSignalFlowStages('modulator', normalizedModType),
    [normalizedModType]
  );

  const besselBands = useMemo(() => {
    if (normalizedModType !== 'FM') return [];
    return computeFmBesselSpectrum(
      sim.metrics.fmBeta,
      params.carrierFrequency,
      params.messageFrequency,
      params.carrierAmplitude,
      8
    );
  }, [normalizedModType, sim.metrics.fmBeta, params.carrierFrequency, params.messageFrequency, params.carrierAmplitude]);

  const toggleGroup = (type: string) => {
    setOpenGroups((prev) => ({ ...prev, [type]: !prev[type] }));
  };

  const handleSelectCircuitBlock = useCallback((node: SelectedCircuitNode | null) => {
    setSelectedCircuitNode(node);
    if (node) {
      setIsInputMenuCollapsed(true);
    }
  }, []);

  const handleSelectStage = useCallback(
    (stage: SignalFlowStage) => {
      onSelectSignal(stage.signalId);
    },
    [onSelectSignal]
  );

  const handlePlaybackChange = useCallback((playing: boolean) => {
    setIsPlayingFlow(playing);
  }, []);

  const renderModGroup = (grp: ModGroupOption) => {
    const isActiveMod = normalizedModType === grp.type;
    const isOpen = openGroups[grp.type] || isActiveMod;
    return (
      <div
        key={grp.type}
        className={`rounded-lg border transition-colors ${
          isActiveMod ? 'border-[#1d5bbf] bg-[#f8fbff]' : 'border-slate-200 bg-white'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            toggleGroup(grp.type);
            if (!isActiveMod) {
              onUpdateParams({ modulationType: grp.type, modulatorArch: grp.defaultArch });
              onSelectSignal('s_mod');
            }
          }}
          className="w-full px-3 py-2 flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-1.5">
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span className="text-xs font-bold text-[#13253b]">{grp.label}</span>
          </div>
          <span className="text-[10px] font-mono text-slate-500">
            {isActiveMod ? 'Active' : `${grp.archs.length} mode${grp.archs.length > 1 ? 's' : ''}`}
          </span>
        </button>

        {isOpen && (
          <div className="px-3 pb-2.5 pt-1 border-t border-slate-100 flex flex-wrap gap-x-3 gap-y-1.5">
            {grp.archs.map((arch) => {
              const checked = isActiveMod && params.modulatorArch === arch.id;
              return (
                <button
                  key={arch.id}
                  type="button"
                  onClick={() => {
                    onUpdateParams({ modulationType: grp.type, modulatorArch: arch.id });
                    onSelectSignal('s_mod');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-700 hover:text-[#163458]"
                >
                  <span
                    className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                      checked ? 'border-[#1d5bbf]' : 'border-slate-400'
                    }`}
                  >
                    {checked && <span className="w-2 h-2 rounded-full bg-[#1d5bbf]" />}
                  </span>
                  <span className={checked ? 'font-semibold text-[#163458]' : ''}>{arch.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderRelevantModParameters = (idPrefix: string) => (
    <div className="flex flex-col gap-2.5">
      {(normalizedModType === 'AM' || normalizedModType === 'DSB-LC') && (
        <SliderRow
          id={`${idPrefix}-mu`}
          label="Modulation Index (μ)"
          value={params.amModIndex}
          min={0.1}
          max={1.6}
          step={0.05}
          unit=""
          affectedTarget="s(t) Envelope"
          formula={params.amModIndex > 1 ? 'Warning: μ > 1 (Overmodulation)' : 'μ = k_a · A_m'}
          onChange={(v) => onUpdateParams({ amModIndex: v })}
        />
      )}

      {normalizedModType === 'SSB' && (
        <div className="flex items-center justify-between text-xs py-1">
          <span className="text-slate-700 font-medium">Selected Sideband</span>
          <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5">
            {(['USB', 'LSB'] as const).map((sb) => (
              <button
                key={sb}
                type="button"
                onClick={() => onUpdateParams({ ssbSideband: sb })}
                className={`px-2.5 py-0.5 rounded text-xs font-mono ${
                  params.ssbSideband === sb ? 'bg-white text-[#163458] font-semibold' : 'text-slate-600'
                }`}
              >
                {sb}
              </button>
            ))}
          </div>
        </div>
      )}

      {(normalizedModType === 'FM' || normalizedModType === 'FSK') && (
        <SliderRow
          id={`${idPrefix}-df`}
          label="Freq Deviation (Δf)"
          value={params.fmFreqDeviation}
          min={10}
          max={180}
          step={2}
          unit="Hz"
          affectedTarget="s(t) Bandwidth"
          formula={`β = Δf/f_m = ${(params.fmFreqDeviation / params.messageFrequency).toFixed(2)}`}
          onChange={(v) => onUpdateParams({ fmFreqDeviation: v })}
        />
      )}

      {normalizedModType === 'PM' && (
        <SliderRow
          id={`${idPrefix}-kp`}
          label="Phase Sensitivity (k_p)"
          value={params.pmPhaseSensitivity}
          min={0.2}
          max={4.0}
          step={0.1}
          unit="rad/V"
          affectedTarget="s(t) Phase"
          onChange={(v) => onUpdateParams({ pmPhaseSensitivity: v })}
        />
      )}

      {(normalizedModType === 'ASK' ||
        normalizedModType === 'FSK' ||
        normalizedModType === 'BPSK' ||
        normalizedModType === 'DPSK' ||
        normalizedModType === 'QPSK' ||
        normalizedModType === 'QAM') && (
        <SliderRow
          id={`${idPrefix}-rb`}
          label="Bit / Symbol Rate (R_b)"
          value={params.bitRateBps}
          min={10}
          max={160}
          step={5}
          unit="bps"
          affectedTarget="Digital Symbols"
          onChange={(v) => onUpdateParams({ bitRateBps: v })}
        />
      )}

      <SliderRow
        id={`${idPrefix}-am`}
        label="Message Amp (A_m)"
        value={params.messageAmplitude}
        min={0.2}
        max={3.0}
        step={0.1}
        unit="V"
        affectedTarget="m(t) & s(t)"
        onChange={(v) => onUpdateParams({ messageAmplitude: v })}
      />

      <SliderRow
        id={`${idPrefix}-fm`}
        label="Message Freq (f_m)"
        value={params.messageFrequency}
        min={5}
        max={80}
        step={1}
        unit="Hz"
        affectedTarget="m(t) Sidebands"
        onChange={(v) => onUpdateParams({ messageFrequency: v })}
      />

      <SliderRow
        id={`${idPrefix}-fc`}
        label="Carrier Freq (f_c)"
        value={params.carrierFrequency}
        min={100}
        max={900}
        step={10}
        unit="Hz"
        affectedTarget="c(t) & s(t)"
        onChange={(v) => onUpdateParams({ carrierFrequency: v })}
      />

      <SliderRow
        id={`${idPrefix}-ac`}
        label="Carrier Amp (A_c)"
        value={params.carrierAmplitude}
        min={0.5}
        max={4.0}
        step={0.1}
        unit="V"
        affectedTarget="c(t) & s(t)"
        onChange={(v) => onUpdateParams({ carrierAmplitude: v })}
      />

      <SliderRow
        id={`${idPrefix}-phic`}
        label="Carrier Phase (φ_c)"
        value={params.carrierPhaseDeg}
        min={0}
        max={360}
        step={5}
        unit="°"
        affectedTarget="c(t) Phasor"
        onChange={(v) => onUpdateParams({ carrierPhaseDeg: v })}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-3 lg:flex-1 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Top Toolbar: Signal Flow Playback + Input Menu Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="toggle-modulator-menu"
            onClick={() => setIsInputMenuCollapsed((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-[#eef5ff] hover:border-[#1d5bbf] text-xs font-semibold text-[#163458] shadow-2xs transition-colors whitespace-nowrap"
          >
            {isInputMenuCollapsed ? (
              <>
                <PanelLeftOpen className="w-4 h-4 text-[#1d5bbf]" />
                <span>Show Input Menu</span>
              </>
            ) : (
              <>
                <PanelLeftClose className="w-4 h-4 text-[#1d5bbf]" />
                <span>Collapse Input Menu</span>
              </>
            )}
          </button>
        </div>

        <div className="flex-1 min-w-0">
          <SignalFlowPlayer
            title="Modulator Flow"
            stages={modStages}
            activeSignalId={activeSignal.metadata.id}
            onSelectStage={handleSelectStage}
            onPlayingStateChange={handlePlaybackChange}
          />
        </div>
      </div>

      {/* Main Independent-Scrollable Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch flex-1 min-h-0">
        {/* Column 1: Organized Collapsible Modulator Input Menu */}
        {!isInputMenuCollapsed && (
          <aside
            data-testid="modulator-input-menu"
            className="lg:col-span-3 lg:h-full min-h-0 bg-white border border-slate-300/90 rounded-xl overflow-hidden shadow-2xs flex flex-col"
          >
            <div className="bg-[#163458] text-white px-4 py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ArrowRight className="w-3.5 h-3.5 text-sky-300" />
                <span>Modulator</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setIsInputMenuCollapsed(true)}
                  title="Collapse menu"
                  aria-label="Collapse Modulator Input Menu"
                  className="p-1 rounded hover:bg-white/15 text-white"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onResetParams}
                  title="Reset parameters"
                  aria-label="Reset parameters"
                  className="p-1 rounded hover:bg-white/15 text-white"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="p-3 flex flex-col gap-3 flex-1 min-h-0 lg:overflow-y-auto overscroll-contain">
              {/* Category 1: Analog Modulation */}
              <div className="flex flex-col gap-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#163458] px-1">
                  Analog Modulation
                </div>
                {MOD_OPTIONS.filter((g) => g.category === 'analog').map(renderModGroup)}
              </div>

              {/* Category 2: Digital Modulation */}
              <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-200">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#163458] px-1">
                  Digital Modulation
                </div>
                {MOD_OPTIONS.filter((g) => g.category === 'digital').map(renderModGroup)}
              </div>

              {/* Relevant Modulator Parameters */}
              <div className="mt-1 pt-3 border-t border-slate-200 flex flex-col gap-2 px-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#163458]">
                  Active Parameters ({normalizedModType})
                </div>
                {renderRelevantModParameters('mod')}
              </div>
            </div>
          </aside>
        )}

        {/* Column 2: Center Modulator Block Diagram + Circuit Block Inspector */}
        <div
          data-testid="modulator-center-panel"
          className={`${
            isInputMenuCollapsed ? 'lg:col-span-6' : 'lg:col-span-4'
          } lg:h-full lg:overflow-y-auto lg:min-h-0 overscroll-contain flex flex-col gap-3 lg:pr-0.5`}
        >
          <ModulatorSchematic
            modulationType={normalizedModType}
            architecture={params.modulatorArch}
            selectedSignalId={selectedSignalId}
            selectedCircuitNodeId={selectedCircuitNode?.id ?? null}
            isPlayingFlow={isPlayingFlow}
            onSelectSignal={onSelectSignal}
            onSelectCircuitBlock={handleSelectCircuitBlock}
          />

          {/* Circuit Block Inspector & Relevant Parameters (especially useful when menu auto-collapses) */}
          {selectedCircuitNode && (
            <section
              data-testid="circuit-block-inspector"
              className="bg-white border border-[#1d5bbf]/50 rounded-xl p-3.5 shadow-2xs flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                <div>
                  <div className="text-[11px] font-mono font-semibold text-[#1d5bbf]">
                    Circuit Block Inspector · {normalizedModType}
                  </div>
                  <h3 className="text-sm font-bold text-[#13253b]">
                    {selectedCircuitNode.title}
                    {selectedCircuitNode.subtitle ? ` (${selectedCircuitNode.subtitle})` : ''}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">{selectedCircuitNode.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsInputMenuCollapsed(false)}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-50 hover:bg-[#eef5ff] text-[11px] font-semibold text-[#163458] shrink-0"
                >
                  Open Menu
                </button>
              </div>

              {selectedCircuitNode.id === 'pa' && (
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['Class A', 'Class B', 'Class C'] as PowerAmpClass[]).map((cls) => (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => onUpdateParams({ powerAmpClass: cls })}
                        className={`px-2 py-1 rounded border text-[11px] font-medium ${
                          params.powerAmpClass === cls
                            ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-semibold'
                            : 'border-slate-300 bg-white text-slate-600'
                        }`}
                      >
                        {cls}
                      </button>
                    ))}
                  </div>
                  <SliderRow
                    id="blk-pa-gain"
                    label="RF Power Amp Gain"
                    value={params.powerAmpGainDb}
                    min={0}
                    max={30}
                    step={1}
                    unit="dB"
                    affectedTarget="s_TX(t)"
                    onChange={(v) => onUpdateParams({ powerAmpGainDb: v })}
                  />
                </div>
              )}

              {selectedCircuitNode.id !== 'pa' && renderRelevantModParameters('blk')}
            </section>
          )}

          {/* Compact Probe Chips & Live Metrics */}
          <div className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500 font-medium">Probe:</span>
              {[
                { id: 'm_processed', label: 'm(t)' },
                { id: 'c_carrier', label: 'c(t)' },
                { id: 's_mod', label: 's(t)' },
                { id: 's_tx', label: 's_TX(t)' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSignal(item.id)}
                  className={`px-2.5 py-1 rounded-md border font-mono text-[11px] transition-colors ${
                    activeSignal.metadata.id === item.id
                      ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-semibold'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
              <div>
                <div className="text-[11px] text-slate-500">BW</div>
                <div className="font-mono font-bold text-[#13253b]">
                  {sim.metrics.theoreticalBandwidthHz.toFixed(0)} Hz
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Efficiency η</div>
                <div className="font-mono font-bold text-[#13253b]">
                  {sim.metrics.amPowerEfficiencyPct.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Status</div>
                <div
                  className={`font-semibold text-[11px] ${
                    sim.metrics.isOvermodulated ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {sim.metrics.isOvermodulated ? 'Overmod (μ>1)' : 'Linear'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Column 3: Independently Scrollable Domain Plots + Bessel Table */}
        <div
          data-testid="modulator-right-panel"
          className={`${
            isInputMenuCollapsed ? 'lg:col-span-6' : 'lg:col-span-5'
          } lg:h-full lg:overflow-y-auto lg:min-h-0 overscroll-contain flex flex-col gap-3.5 lg:pr-1`}
        >
          {expandedPlot !== 'none' ? (
            <section className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-bold text-[#13253b] capitalize">
                  {expandedPlot === 'phasor' ? 'Phase Domain' : `${expandedPlot} Domain`} — {activeSignal.metadata.label}
                </h3>
                <button
                  type="button"
                  onClick={() => setExpandedPlot('none')}
                  className="p-1.5 rounded border border-slate-200 bg-slate-50 text-slate-600 hover:text-[#163458]"
                  aria-label="Restore layout"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {expandedPlot === 'time' && <TimeDomainPlot signal={activeSignal} heightClass="h-80" />}
              {expandedPlot === 'frequency' && <FrequencyDomainPlot signal={activeSignal} heightClass="h-80" />}
              {expandedPlot === 'phasor' && <PhasorDomainPlot signal={activeSignal} heightClass="h-80" />}
              {expandedPlot === 'waterfall' && <WaterfallPlot signal={activeSignal} heightClass="h-80" />}
            </section>
          ) : (
            <>
              <section className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[14px] font-bold text-[#13253b]">Time Domain</h3>
                    <div className="text-[11px] font-mono text-[#1d5bbf]">
                      {activeSignal.metadata.label} · {activeSignal.metadata.equation}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedPlot('time')}
                    aria-label="Expand Time Domain"
                    className="p-1 rounded border border-slate-200 bg-slate-50 text-slate-500 hover:text-[#163458]"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <TimeDomainPlot signal={activeSignal} heightClass="h-44" compact />
              </section>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <section className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[14px] font-bold text-[#13253b]">Frequency Domain</h3>
                    <button
                      type="button"
                      onClick={() => setExpandedPlot('frequency')}
                      aria-label="Expand Frequency Domain"
                      className="p-1 rounded border border-slate-200 bg-slate-50 text-slate-500 hover:text-[#163458]"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <FrequencyDomainPlot signal={activeSignal} heightClass="h-44" compact />
                </section>

                <section className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[14px] font-bold text-[#13253b]">Phase Domain</h3>
                    <button
                      type="button"
                      onClick={() => setExpandedPlot('phasor')}
                      aria-label="Expand Phase Domain"
                      className="p-1 rounded border border-slate-200 bg-slate-50 text-slate-500 hover:text-[#163458]"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <PhasorDomainPlot signal={activeSignal} heightClass="h-40" compact />
                </section>
              </div>
            </>
          )}

          {/* FM Bessel-Spectrum Explorer when FM is selected */}
          {normalizedModType === 'FM' && besselBands.length > 0 && (
            <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#13253b]">
                    FM Bessel-Spectrum Explorer (J_n(β), β = {sim.metrics.fmBeta.toFixed(2)})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Carson&apos;s Rule BW = 2(Δf + f_m) = {sim.metrics.carsonBandwidthHz.toFixed(1)} Hz
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateParams({
                      fmFreqDeviation: Number((2.405 * params.messageFrequency).toFixed(1)),
                    })
                  }
                  className="px-3 py-1 rounded-lg border border-blue-200 bg-[#eef5ff] text-xs font-medium text-[#163458] hover:bg-blue-100"
                >
                  Set Carrier Null (β = 2.405)
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs tabular-nums border border-slate-200">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-2.5 py-1.5">Order n</th>
                      {besselBands.slice(0, 8).map((b) => (
                        <th key={b.order} className="px-2.5 py-1.5">
                          J_{b.order}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-100">
                      <td className="px-2.5 py-1.5 text-slate-500">Amp (V)</td>
                      {besselBands.slice(0, 8).map((b) => (
                        <td key={b.order} className="px-2.5 py-1.5 text-slate-900">
                          {b.amplitude.toFixed(2)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-2.5 py-1.5 text-slate-500">Power %</td>
                      {besselBands.slice(0, 8).map((b) => (
                        <td key={b.order} className="px-2.5 py-1.5 text-[#1d5bbf]">
                          {b.relativePowerPct.toFixed(1)}%
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
