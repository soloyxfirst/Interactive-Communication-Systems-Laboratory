import React, { useCallback, useMemo, useState } from 'react';
import {
  ArrowRight,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
} from 'lucide-react';
import { DemodulatorSchematic } from '../components/DemodulatorSchematic';
import type { SelectedCircuitNode } from '../components/ModulatorSchematic';
import { SliderRow } from '../components/ParameterPanel';
import { SignalFlowPlayer } from '../components/SignalFlowPlayer';
import { FrequencyDomainPlot } from '../components/charts/FrequencyDomainPlot';
import { PhasorDomainPlot } from '../components/charts/PhasorDomainPlot';
import { TimeDomainPlot } from '../components/charts/TimeDomainPlot';
import type { DemodulatorArchitecture, ModulationType, SimulationParams, SimulationResult } from '../dsp/types';
import { getSignalFlowStages, type SignalFlowStage } from '../utils/signalFlowStages';

interface DemodulationLabViewProps {
  sim: SimulationResult;
  params: SimulationParams;
  selectedSignalId: string;
  onSelectSignal: (signalId: string) => void;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
  onResetParams: () => void;
}

const DEMOD_SECTIONS: Array<{
  title: string;
  items: Array<{ id: DemodulatorArchitecture; label: string; modMatch?: ModulationType }>;
}> = [
  {
    title: 'AM / DSB-LC Demodulation',
    items: [
      { id: 'am-square-law', label: 'Square Law Detector', modMatch: 'AM' },
      { id: 'am-envelope', label: 'Envelope Detector', modMatch: 'AM' },
      { id: 'am-synchronous', label: 'Synchronous Detector', modMatch: 'AM' },
    ],
  },
  {
    title: 'DSB-SC Demodulation',
    items: [
      { id: 'dsb-coherent', label: 'Coherent Detection', modMatch: 'DSB-SC' },
      { id: 'dsb-costas', label: 'Costas Loop', modMatch: 'DSB-SC' },
    ],
  },
  {
    title: 'SSB / VSB / FM / PM / Digital Demodulators',
    items: [
      { id: 'ssb-coherent', label: 'SSB Coherent Demodulator', modMatch: 'SSB' },
      { id: 'vsb-coherent', label: 'VSB Coherent Demodulator', modMatch: 'VSB' },
      { id: 'fm-slope', label: 'FM Simple Slope', modMatch: 'FM' },
      { id: 'fm-balanced-slope', label: 'FM Balanced Slope', modMatch: 'FM' },
      { id: 'fm-foster-seeley', label: 'Foster-Seeley Phase', modMatch: 'FM' },
      { id: 'fm-ratio', label: 'Ratio Detector', modMatch: 'FM' },
      { id: 'fm-zero-crossing', label: 'Zero-Crossing Det.', modMatch: 'FM' },
      { id: 'fm-pll', label: 'FM PLL Demodulator', modMatch: 'FM' },
      { id: 'pm-phase-detector', label: 'PM Phase Detector', modMatch: 'PM' },
      { id: 'pm-pll', label: 'PM PLL Demodulator', modMatch: 'PM' },
      { id: 'digital-ask-demod', label: 'ASK Demodulator', modMatch: 'ASK' },
      { id: 'digital-fsk-demod', label: 'FSK Demodulator', modMatch: 'FSK' },
      { id: 'digital-bpsk-demod', label: 'BPSK Demodulator', modMatch: 'BPSK' },
      { id: 'digital-dpsk-demod', label: 'DPSK Demodulator', modMatch: 'PSK' },
      { id: 'digital-qpsk-demod', label: 'QPSK Demodulator', modMatch: 'QPSK' },
      { id: 'digital-qam-demod', label: 'QAM Demodulator', modMatch: 'QAM' },
    ],
  },
];

function getDemodProbeChips(
  arch: DemodulatorArchitecture,
  superhetEnabled: boolean
): Array<{ id: string; label: string }> {
  let base: Array<{ id: string; label: string }>;
  switch (arch) {
    case 'am-envelope':
      base = [
        { id: 'r_received', label: 'r(t)' },
        { id: 'rx_rf_amp', label: 'v_RF(t)' },
        { id: 'demod_diode', label: 'v_D(t)' },
        { id: 'demod_rc_env', label: 'v_RC(t)' },
        { id: 'm_recovered', label: 'm̂(t)' },
      ];
      break;
    case 'am-square-law':
      base = [
        { id: 'r_received', label: 'r(t)' },
        { id: 'rx_rf_amp', label: 'v_RF(t)' },
        { id: 'demod_squared', label: 'r²(t)' },
        { id: 'm_recovered', label: 'm̂(t)' },
      ];
      break;
    case 'am-synchronous':
    case 'dsb-coherent':
    case 'ssb-coherent':
    case 'vsb-coherent':
      base = [
        { id: 'r_received', label: 'r(t)' },
        { id: 'c_carrier', label: 'LO c(t)' },
        { id: 'demod_product', label: 'v(t)' },
        { id: 'm_recovered', label: 'm̂(t)' },
      ];
      break;
    case 'dsb-costas':
      base = [
        { id: 'r_received', label: 'r(t)' },
        { id: 'costas_ui', label: 'u_I(t)' },
        { id: 'costas_uq', label: 'u_Q(t)' },
        { id: 'costas_ud', label: 'u_d(t)' },
        { id: 'costas_uf', label: 'u_f(t)' },
        { id: 'm_recovered', label: 'm̂(t)' },
      ];
      break;
    case 'fm-slope':
    case 'fm-balanced-slope':
    case 'fm-foster-seeley':
    case 'fm-ratio':
      base = [
        { id: 'r_received', label: 'r(t)' },
        { id: 'rx_rf_amp', label: 'v_RF(t)' },
        { id: 'fm_to_am', label: 'AM(t)' },
        { id: 'm_recovered', label: 'm̂(t)' },
      ];
      break;
    case 'fm-zero-crossing':
      base = [
        { id: 'r_received', label: 'r(t)' },
        { id: 'rx_rf_amp', label: 'v_RF(t)' },
        { id: 'fm_zc_pulses', label: 'Pulses' },
        { id: 'm_recovered', label: 'm̂(t)' },
      ];
      break;
    case 'fm-pll':
    case 'pm-pll':
      base = [
        { id: 'r_received', label: 'r(t)' },
        { id: 'pll_pd', label: 'V_e(t)' },
        { id: 'pll_vd', label: 'V_d(t)' },
        { id: 'm_recovered', label: 'm̂(t)' },
      ];
      break;
    case 'digital-fsk-demod':
      base = [
        { id: 'r_received', label: 'r(t)' },
        { id: 'rx_rf_amp', label: 'v_RF(t)' },
        { id: 'fsk_m0_lpf', label: 'm₀(t)' },
        { id: 'fsk_m1_lpf', label: 'm₁(t)' },
        { id: 'm_recovered', label: 'm̂(t)' },
      ];
      break;
    case 'digital-ask-demod':
    case 'digital-dpsk-demod':
      base = [
        { id: 'r_received', label: 'r(t)' },
        { id: 'rx_rf_amp', label: 'v_RF(t)' },
        { id: 'demod_product', label: 'mix(t)' },
        { id: 'm_recovered', label: 'm̂(t)' },
      ];
      break;
    default:
      base = [
        { id: 'r_received', label: 'r(t)' },
        { id: 'rx_rf_amp', label: 'v_RF(t)' },
        { id: 'm_recovered', label: 'm̂(t)' },
      ];
      break;
  }

  if (superhetEnabled) {
    return [...base.slice(0, -1), { id: 'rx_if_stage', label: 'v_IF(t)' }, base[base.length - 1]];
  }
  return base;
}

export const DemodulationLabView: React.FC<DemodulationLabViewProps> = ({
  sim,
  params,
  selectedSignalId,
  onSelectSignal,
  onUpdateParams,
  onResetParams,
}) => {
  const activeSignal = sim.signals[selectedSignalId] ?? sim.signals.m_recovered;
  const [expandedPlot, setExpandedPlot] = useState<'none' | 'time' | 'frequency' | 'phasor'>('none');
  const [isInputMenuCollapsed, setIsInputMenuCollapsed] = useState(false);
  const [selectedCircuitNode, setSelectedCircuitNode] = useState<SelectedCircuitNode | null>(null);
  const [isPlayingFlow, setIsPlayingFlow] = useState(false);
  const [showOtherDemods, setShowOtherDemods] = useState<boolean>(
    params.modulationType !== 'AM' && params.modulationType !== 'DSB-SC' && params.modulationType !== 'DSB-LC'
  );

  const demodStages = useMemo(
    () => getSignalFlowStages('demodulator', params.modulationType),
    [params.modulationType]
  );

  const probeChips = useMemo(
    () => getDemodProbeChips(params.demodulatorArch, params.superhetEnabled),
    [params.demodulatorArch, params.superhetEnabled]
  );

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

  // Theoretical FM Threshold vs AM Pre/Post SNR comparison curve
  const thresholdPoints = Array.from({ length: 14 }, (_, i) => {
    const cnr = i * 3;
    const amPost = cnr;
    const fmGain =
      10 *
      Math.log10(
        3 * Math.pow(Math.max(0.5, sim.metrics.fmBeta), 2) * (Math.max(0.5, sim.metrics.fmBeta) + 1)
      );
    const fmPenalty = cnr < 11 ? (11 - cnr) * 2.2 : 0;
    const fmPost = Math.max(-5, cnr + fmGain - fmPenalty);
    return { cnr, amPost, fmPost };
  });

  const renderRelevantDemodParameters = (idPrefix: string, blockId?: string | null) => {
    const isEnvelope = params.demodulatorArch === 'am-envelope';
    const isPllOrCostas =
      params.demodulatorArch === 'dsb-costas' ||
      params.demodulatorArch === 'fm-pll' ||
      params.demodulatorArch === 'pm-pll';
    const isFm = params.demodulatorArch.startsWith('fm-');
    const isCoherentOrOsc =
      isPllOrCostas ||
      params.demodulatorArch === 'am-synchronous' ||
      params.demodulatorArch === 'dsb-coherent' ||
      params.demodulatorArch === 'ssb-coherent' ||
      params.demodulatorArch === 'vsb-coherent' ||
      params.demodulatorArch === 'pm-phase-detector' ||
      params.demodulatorArch.startsWith('digital-');

    const showRc =
      isEnvelope &&
      (!blockId || blockId === 'rc' || blockId === 'diode' || blockId === 'in');
    const showPllBw =
      isPllOrCostas &&
      (!blockId || blockId === 'lf' || blockId === 'lpf' || blockId === 'vco' || blockId === 'pd' || blockId === 'amp');
    const showLpf =
      !blockId ||
      blockId === 'lpf' ||
      blockId === 'lpfi' ||
      blockId === 'lpfq' ||
      blockId === 'lf' ||
      blockId === 'dcb' ||
      blockId === 'out' ||
      blockId === 'env';
    const showOscControls =
      !blockId ||
      isCoherentOrOsc ||
      blockId === 'vco' ||
      blockId === 'lo' ||
      blockId === 'pd' ||
      blockId === 'prod' ||
      blockId === 'mi' ||
      blockId === 'mq' ||
      blockId === 'ps90' ||
      blockId === 'det' ||
      blockId === 'in';

    return (
      <div className="flex flex-col gap-3">
        {showRc && (
          <SliderRow
            id={`${idPrefix}-rc`}
            label="RC Time Constant (τ = R·C)"
            value={params.rcTimeConstantMs}
            min={0.5}
            max={15}
            step={0.25}
            unit="ms"
            affectedTarget="v_RC(t) Envelope"
            formula={`1/f_c ≪ τ ≪ 1/f_m (${(1000 / Math.max(1, params.messageFrequency)).toFixed(1)} ms)`}
            onChange={(v) => onUpdateParams({ rcTimeConstantMs: v })}
          />
        )}

        {showPllBw && (
          <SliderRow
            id={`${idPrefix}-pllbw`}
            label="PLL / Costas Loop Bandwidth"
            value={params.pllLoopBandwidthHz}
            min={5}
            max={150}
            step={5}
            unit="Hz"
            affectedTarget="Carrier Lock Speed"
            onChange={(v) => onUpdateParams({ pllLoopBandwidthHz: v })}
          />
        )}

        {showLpf && (
          <SliderRow
            id={`${idPrefix}-lpf-bw`}
            label="Loop / Baseband LPF Cutoff"
            value={params.lpfCutoffHz}
            min={15}
            max={250}
            step={5}
            unit="Hz"
            affectedTarget="m̂(t) Bandwidth"
            onChange={(v) => onUpdateParams({ lpfCutoffHz: v })}
          />
        )}

        {showOscControls && (
          <>
            <SliderRow
              id={`${idPrefix}-vco-fc`}
              label="VCO / LO Center Frequency"
              value={params.carrierFrequency}
              min={100}
              max={900}
              step={10}
              unit="Hz"
              affectedTarget="VCO / LO"
              onChange={(v) => onUpdateParams({ carrierFrequency: v })}
            />

            <SliderRow
              id={`${idPrefix}-lo-df`}
              label="LO Frequency Offset (Δf_LO)"
              value={params.loFreqOffsetHz}
              min={-30}
              max={30}
              step={1}
              unit="Hz"
              affectedTarget="Coherent Drift"
              onChange={(v) => onUpdateParams({ loFreqOffsetHz: v })}
            />

            <SliderRow
              id={`${idPrefix}-phase-err`}
              label="Phase Error Indicator (φ)"
              value={params.loPhaseErrorDeg}
              min={-90}
              max={90}
              step={5}
              unit="°"
              affectedTarget="Coherent Phase"
              displayValueOverride={
                params.demodulatorArch === 'dsb-costas'
                  ? `${sim.metrics.costasPhaseErrorDeg.toFixed(1)}°`
                  : undefined
              }
              onChange={(v) => onUpdateParams({ loPhaseErrorDeg: v })}
            />
          </>
        )}

        {isFm && (
          <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
            <span className="text-slate-700 font-medium">FM De-Emphasis Filter (75 µs)</span>
            <button
              type="button"
              onClick={() => onUpdateParams({ deEmphasisEnabled: !params.deEmphasisEnabled })}
              className={`px-2.5 py-1 rounded border text-[11px] font-semibold transition-colors ${
                params.deEmphasisEnabled
                  ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458]'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              {params.deEmphasisEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
        )}

        <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
          <span className="text-slate-700 font-medium">Superheterodyne IF Stage</span>
          <button
            type="button"
            onClick={() => onUpdateParams({ superhetEnabled: !params.superhetEnabled })}
            className={`px-2.5 py-1 rounded border text-[11px] font-semibold transition-colors ${
              params.superhetEnabled
                ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458]'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            {params.superhetEnabled ? 'ON (IF Probe)' : 'OFF'}
          </button>
        </div>

        {params.superhetEnabled && (
          <SliderRow
            id={`${idPrefix}-if-freq`}
            label="Intermediate Frequency (f_IF)"
            value={params.ifFreqHz}
            min={60}
            max={300}
            step={10}
            unit="Hz"
            affectedTarget="v_IF(t)"
            onChange={(v) => onUpdateParams({ ifFreqHz: v })}
          />
        )}
      </div>
    );
  };

  const renderRadioList = (items: Array<{ id: DemodulatorArchitecture; label: string; modMatch?: ModulationType }>) =>
    items.map((item) => {
      const active = params.demodulatorArch === item.id;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => {
            const patch: Partial<SimulationParams> = {
              demodulatorArch: item.id,
              matchTxModulation: false,
            };
            const isAmFamilyMatch =
              item.modMatch === 'AM' && (params.modulationType === 'AM' || params.modulationType === 'DSB-LC');
            const isQpskOrDigitalMatch =
              item.modMatch === 'QPSK' &&
              (params.modulationType === 'ASK' ||
                params.modulationType === 'FSK' ||
                params.modulationType === 'BPSK' ||
                params.modulationType === 'QPSK' ||
                params.modulationType === 'PSK' ||
                params.modulationType === 'QAM');
            if (item.modMatch && !isAmFamilyMatch && !isQpskOrDigitalMatch && params.modulationType !== item.modMatch) {
              patch.modulationType = item.modMatch;
            }
            onUpdateParams(patch);
            setSelectedCircuitNode(null);
            onSelectSignal('m_recovered');
          }}
          className={`px-2.5 py-2 rounded-lg border text-xs flex items-center gap-2 text-left transition-colors ${
            active
              ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-semibold'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span
            className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
              active ? 'border-[#1d5bbf]' : 'border-slate-400'
            }`}
          >
            {active && <span className="w-2 h-2 rounded-full bg-[#1d5bbf]" />}
          </span>
          <span className="truncate">{item.label}</span>
        </button>
      );
    });

  return (
    <div className="flex flex-col gap-3 lg:flex-1 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Top Toolbar: Input Menu Toggle + Signal Flow Player */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="toggle-demodulator-menu"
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
            title="Demodulator Flow"
            stages={demodStages}
            activeSignalId={activeSignal.metadata.id}
            onSelectStage={handleSelectStage}
            onPlayingStateChange={handlePlaybackChange}
          />
        </div>
      </div>

      {/* 3-Column Independent-Scrollable Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch flex-1 min-h-0">
        {/* Column 1: Independently Scrollable Collapsible Demodulator Sidebar */}
        {!isInputMenuCollapsed && (
          <aside
            data-testid="left-scroll-panel"
            className="lg:col-span-3 lg:h-full min-h-0 bg-white border border-slate-300/90 rounded-xl overflow-hidden shadow-2xs flex flex-col"
          >
            <div className="bg-[#163458] text-white px-4 py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ArrowRight className="w-3.5 h-3.5 text-sky-300" />
                <span>Demodulator</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setIsInputMenuCollapsed(true)}
                  title="Collapse menu"
                  aria-label="Collapse Demodulator Input Menu"
                  className="p-1 rounded hover:bg-white/15 text-white"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onResetParams}
                  title="Reset"
                  aria-label="Reset demodulator parameters"
                  className="p-1 rounded hover:bg-white/15 text-white"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="p-4 flex flex-col gap-4 flex-1 min-h-0 lg:overflow-y-auto overscroll-contain">
              {/* AM Demodulation */}
              <div className="flex flex-col gap-1.5">
                <div className="text-xs font-bold text-[#13253b] mb-0.5">{DEMOD_SECTIONS[0].title}</div>
                {renderRadioList(DEMOD_SECTIONS[0].items)}
              </div>

              {/* DSB-SC Demodulation */}
              <div className="flex flex-col gap-1.5 border-t border-slate-200 pt-3">
                <div className="text-xs font-bold text-[#13253b] mb-0.5">{DEMOD_SECTIONS[1].title}</div>
                {renderRadioList(DEMOD_SECTIONS[1].items)}
              </div>

              {/* Expandable SSB / VSB / FM / PM / Digital */}
              <div className="border-t border-slate-200 pt-3 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setShowOtherDemods((v) => !v)}
                  className="flex items-center justify-between text-xs font-bold text-[#163458] hover:text-[#1d5bbf]"
                >
                  <span>{DEMOD_SECTIONS[2].title}</span>
                  <span className="text-[11px] font-mono">{showOtherDemods ? '−' : '+'}</span>
                </button>
                {showOtherDemods && (
                  <div className="flex flex-col gap-1.5">
                    {renderRadioList(DEMOD_SECTIONS[2].items)}
                  </div>
                )}
              </div>

              {/* Active Demodulator Parameters */}
              <div className="border-t border-slate-200 pt-3">
                {renderRelevantDemodParameters('demod')}
              </div>
            </div>
          </aside>
        )}

        {/* Column 2: Demodulator Schematic + Circuit Block Inspector + Wire Probe Chips */}
        <div
          data-testid="demodulator-center-panel"
          className={`${
            isInputMenuCollapsed ? 'lg:col-span-6' : 'lg:col-span-4'
          } lg:h-full lg:overflow-y-auto lg:min-h-0 overscroll-contain flex flex-col gap-3.5 lg:pr-0.5`}
        >
          <DemodulatorSchematic
            architecture={params.demodulatorArch}
            superhetEnabled={params.superhetEnabled}
            selectedSignalId={selectedSignalId}
            selectedCircuitNodeId={selectedCircuitNode?.id ?? null}
            isPlayingFlow={isPlayingFlow}
            isExpanded={isInputMenuCollapsed}
            onToggleExpand={() => setIsInputMenuCollapsed((v) => !v)}
            onSelectSignal={onSelectSignal}
            onSelectCircuitBlock={handleSelectCircuitBlock}
          />

          {/* Circuit Block Inspector & Relevant Parameters (auto-expands schematic when clicked) */}
          {selectedCircuitNode && (
            <section
              data-testid="demod-circuit-block-inspector"
              className="bg-white border border-[#1d5bbf]/50 rounded-xl p-3.5 shadow-2xs flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                <div>
                  <div className="text-[11px] font-mono font-semibold text-[#1d5bbf]">
                    Circuit Block Inspector · {params.demodulatorArch}
                  </div>
                  <h3 className="text-sm font-bold text-[#13253b]">
                    {selectedCircuitNode.title}
                    {selectedCircuitNode.subtitle
                      ? selectedCircuitNode.subtitle.startsWith('(')
                        ? ` ${selectedCircuitNode.subtitle}`
                        : ` (${selectedCircuitNode.subtitle})`
                      : ''}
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

              {renderRelevantDemodParameters('demod-blk', selectedCircuitNode.id)}
            </section>
          )}

          <div className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500 font-medium">Probe:</span>
              {probeChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => onSelectSignal(chip.id)}
                  className={`px-2 py-1 rounded-md border font-mono text-[11px] transition-colors ${
                    activeSignal.metadata.id === chip.id
                      ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-semibold'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
              <div>
                <div className="text-[11px] text-slate-500">Match ρ</div>
                <div className="font-mono font-bold text-emerald-700">
                  {(sim.metrics.reconstructionCorrelation * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Pre-Det SNR</div>
                <div className="font-mono font-bold text-[#13253b]">
                  {sim.metrics.preDetectionSnrDb.toFixed(1)} dB
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">
                  {params.demodulatorArch === 'dsb-costas' ? 'Phase Error' : 'Post-Det SNR'}
                </div>
                <div className="font-mono font-bold text-[#1d5bbf]">
                  {params.demodulatorArch === 'dsb-costas'
                    ? `${sim.metrics.costasPhaseErrorDeg.toFixed(1)}°`
                    : `${sim.metrics.postDetectionSnrDb.toFixed(1)} dB`}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Column 3: Stacked Time Domain + Frequency & Phasor + Threshold Curve */}
        <div
          data-testid="right-scroll-panel"
          className={`${
            isInputMenuCollapsed ? 'lg:col-span-6' : 'lg:col-span-5'
          } lg:h-full lg:overflow-y-auto lg:min-h-0 overscroll-contain flex flex-col gap-3.5 lg:pr-1`}
        >
          {expandedPlot !== 'none' ? (
            <section className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-bold text-[#13253b]">
                  {expandedPlot === 'time' && `Time Domain — ${activeSignal.metadata.label}`}
                  {expandedPlot === 'frequency' && `Frequency Domain — ${activeSignal.metadata.label}`}
                  {expandedPlot === 'phasor' && `Phasor Domain / Phase Error — ${activeSignal.metadata.label}`}
                </h2>
                <button
                  type="button"
                  onClick={() => setExpandedPlot('none')}
                  aria-label="Restore layout"
                  className="p-1.5 rounded border border-slate-200 bg-slate-50 text-slate-600 hover:text-[#163458]"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {expandedPlot === 'time' && <TimeDomainPlot signal={activeSignal} heightClass="h-80" />}
              {expandedPlot === 'frequency' && <FrequencyDomainPlot signal={activeSignal} heightClass="h-80" />}
              {expandedPlot === 'phasor' && <PhasorDomainPlot signal={activeSignal} heightClass="h-80" showIQAxes />}
            </section>
          ) : (
            <>
              <section className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-[#13253b]">Time Domain</h2>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3 border-t-2 border-dashed border-orange-500 inline-block" />
                        Original / Reference
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3 border-t-2 border-emerald-600 inline-block" />
                        {activeSignal.metadata.label}
                      </span>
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
                    <h2 className="text-[14px] font-bold text-[#13253b]">Frequency Domain</h2>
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
                    <h2 className="text-[13.5px] font-bold text-[#13253b]">Phasor Domain / Phase Error</h2>
                    <button
                      type="button"
                      onClick={() => setExpandedPlot('phasor')}
                      aria-label="Expand Phasor Domain"
                      className="p-1 rounded border border-slate-200 bg-slate-50 text-slate-500 hover:text-[#163458]"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <PhasorDomainPlot signal={activeSignal} heightClass="h-40" compact showIQAxes />
                </section>
              </div>
            </>
          )}

          {/* Pre-Detection CNR vs Post-Detection SNR & FM Threshold Curve */}
          <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#13253b]">
                  Pre-Detection CNR vs. Post-Detection SNR &amp; FM Threshold Effect
                </h3>
                <p className="text-xs text-slate-500">
                  FM achieves wideband SNR gain above ~11 dB CNR; below threshold, noise capture degrades recovery.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                <span className="text-[#1d5bbf] font-semibold">
                  — FM (β={sim.metrics.fmBeta.toFixed(1)})
                </span>
                <span className="text-slate-500">-- AM Linear</span>
                <span className="font-semibold text-[#13253b]">
                  Channel SNR: {sim.metrics.preDetectionSnrDb.toFixed(1)} dB
                </span>
              </div>
            </div>

            <svg viewBox="0 0 600 120" className="w-full h-28">
              <line x1="42" y1="10" x2="42" y2="96" stroke="#cbd5e1" />
              <line x1="42" y1="96" x2="580" y2="96" stroke="#cbd5e1" />
              <line
                x1={42 + (11 / 39) * 530}
                y1="10"
                x2={42 + (11 / 39) * 530}
                y2="96"
                stroke="#f59e0b"
                strokeDasharray="4 3"
              />
              <text
                x={46 + (11 / 39) * 530}
                y="20"
                fontSize="9.5"
                fill="#b45309"
                fontFamily="IBM Plex Mono, monospace"
              >
                FM Threshold (~11 dB)
              </text>

              <polyline
                fill="none"
                stroke="#64748b"
                strokeWidth="1.8"
                strokeDasharray="4 3"
                points={thresholdPoints
                  .map((pt) => {
                    const x = 42 + (pt.cnr / 39) * 530;
                    const y = 92 - Math.max(0, Math.min(55, pt.amPost + 5)) * 1.4;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
              />

              <polyline
                fill="none"
                stroke="#1d5bbf"
                strokeWidth="2.2"
                points={thresholdPoints
                  .map((pt) => {
                    const x = 42 + (pt.cnr / 39) * 530;
                    const y = 92 - Math.max(0, Math.min(55, pt.fmPost + 5)) * 1.4;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
              />

              <circle
                cx={42 + (Math.max(0, Math.min(39, sim.metrics.preDetectionSnrDb)) / 39) * 530}
                cy={92 - Math.max(0, Math.min(55, sim.metrics.postDetectionSnrDb + 5)) * 1.4}
                r="4.5"
                fill="#ea580c"
              />

              <text x="42" y="112" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Mono, monospace">
                0 dB CNR
              </text>
              <text x="530" y="112" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Mono, monospace">
                39 dB CNR
              </text>
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
};
