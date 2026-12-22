import React, { useCallback, useMemo, useState } from 'react';
import { ArrowRight, Binary, Film, Radio, RotateCcw, Volume2 } from 'lucide-react';
import { FrequencyInputControl } from '../components/FrequencyInputControl';
import { SliderRow } from '../components/ParameterPanel';
import { SignalAnalyzerWorkspace } from '../components/SignalAnalyzerWorkspace';
import { SignalFlowPlayer } from '../components/SignalFlowPlayer';
import type { VideoFrameSnapshot } from '../components/VideoAnalysisPanel';
import type { ConversionPipelineResult } from '../dsp/pipeline';
import type { ModulationType, PowerAmpClass, SimulationParams, SimulationResult } from '../dsp/types';
import type { UploadedAudioAsset } from '../utils/audioUpload';
import {
  formatFrequency,
  resolveEquivalentCarrierModel,
  RF_CARRIER_PRESETS_HZ,
} from '../utils/frequencyUnits';
import { getSignalFlowStages, type SignalFlowStage } from '../utils/signalFlowStages';
import type { UploadedVideoAsset } from '../utils/videoUpload';
import type { NavTab } from './HomeView';

interface TransmitterViewProps {
  sim: SimulationResult;
  params: SimulationParams;
  pipeline?: ConversionPipelineResult;
  selectedSignalId: string;
  uploadedAudio?: UploadedAudioAsset | null;
  uploadedVideo?: UploadedVideoAsset | null;
  videoFrameSnapshot?: VideoFrameSnapshot | null;
  onSelectSignal: (signalId: string) => void;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
  onResetParams: () => void;
  onNavigate: (tab: NavTab) => void;
}

const ANALOG_TX_MODS: Array<{ type: ModulationType; label: string; arch: SimulationParams['modulatorArch'] }> = [
  { type: 'AM', label: 'AM', arch: 'am-standard' },
  { type: 'DSB-SC', label: 'DSB-SC', arch: 'dsb-balanced' },
  { type: 'DSB-LC', label: 'DSB-LC', arch: 'dsb-lc-standard' },
  { type: 'SSB', label: 'SSB', arch: 'ssb-hartley' },
  { type: 'FM', label: 'FM', arch: 'fm-direct' },
  { type: 'PM', label: 'PM', arch: 'pm-direct' },
];

const DIGITAL_TX_MODS: Array<{ type: ModulationType; label: string; arch: SimulationParams['modulatorArch'] }> = [
  { type: 'ASK', label: 'ASK', arch: 'digital-ask' },
  { type: 'FSK', label: 'FSK', arch: 'digital-fsk' },
  { type: 'BPSK', label: 'BPSK', arch: 'digital-bpsk' },
  { type: 'QPSK', label: 'QPSK', arch: 'digital-qpsk' },
  { type: 'DPSK', label: 'DPSK', arch: 'digital-dpsk' },
  { type: 'QAM', label: 'QAM', arch: 'digital-qam' },
];

const DIGITAL_MOD_SET = new Set<ModulationType>(['ASK', 'FSK', 'BPSK', 'QPSK', 'DPSK', 'PSK', 'QAM']);

export const TransmitterView: React.FC<TransmitterViewProps> = ({
  sim,
  params,
  pipeline,
  selectedSignalId,
  uploadedAudio = null,
  uploadedVideo = null,
  videoFrameSnapshot = null,
  onSelectSignal,
  onUpdateParams,
  onResetParams,
  onNavigate,
}) => {
  const [isPlayingFlow, setIsPlayingFlow] = useState(false);

  const txCategory: 'analog' | 'digital' =
    params.txCategory ?? (DIGITAL_MOD_SET.has(params.modulationType) ? 'digital' : 'analog');
  const activeModList = txCategory === 'digital' ? DIGITAL_TX_MODS : ANALOG_TX_MODS;
  const isDigitalMod = DIGITAL_MOD_SET.has(params.modulationType);

  const actualCarrierHz = params.actualCarrierFreqHz ?? params.carrierFrequency;
  const carrierModel = useMemo(
    () => resolveEquivalentCarrierModel(actualCarrierHz, params.messageFrequency, params.fs),
    [actualCarrierHz, params.messageFrequency, params.fs]
  );

  const txStages = useMemo(
    () => getSignalFlowStages('transmitter', params.modulationType),
    [params.modulationType]
  );

  const handleSelectStage = useCallback(
    (stage: SignalFlowStage) => {
      onSelectSignal(stage.signalId);
    },
    [onSelectSignal]
  );

  const handlePlayingStateChange = useCallback((playing: boolean) => {
    setIsPlayingFlow(playing);
  }, []);

  const detectedInputLabel =
    params.waveform === 'video-scan' && uploadedVideo
      ? `Uploaded Video (${uploadedVideo.name})`
      : params.waveform === 'audio-voice' && uploadedAudio
        ? `Uploaded Audio (${uploadedAudio.fileName})`
        : params.inputMode === 'digital'
          ? `Digital / PCM Bit Stream (${pipeline?.pcmResult?.bits.length ?? 0} bits)`
          : `Analog Baseband (${params.waveform})`;

  const bitsPerSymbol =
    params.modulationType === 'QAM' ? 4 : params.modulationType === 'QPSK' ? 2 : 1;
  const symbolRateBaud = params.bitRateBps / bitsPerSymbol;

  const activeSignal = sim.signals[selectedSignalId] ?? sim.signals.s_tx;
  const isMsgActive = selectedSignalId === 'm_processed';
  const isModActive = selectedSignalId === 's_mod';
  const isTxActive = selectedSignalId === 's_tx';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch lg:flex-1 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Left Sidebar: Transmitter */}
      <aside
        data-testid="left-scroll-panel"
        className="lg:col-span-3 lg:h-full lg:min-h-0 bg-white border border-slate-300/90 rounded-xl overflow-hidden shadow-2xs flex flex-col"
      >
        <div className="bg-[#163458] text-white px-4 py-2.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ArrowRight className="w-3.5 h-3.5 text-sky-300" />
            <span>Transmitter</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetParams}
              title="Reset"
              className="p-1 rounded hover:bg-white/15 text-white"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <Radio className="w-4 h-4 text-sky-200" />
          </div>
        </div>

        <div className="p-4 flex flex-col gap-4 flex-1 min-h-0 lg:overflow-y-auto overscroll-contain">
          {/* Separated Analog vs. Digital Modulation Categories */}
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold text-slate-700">Modulation Category</div>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-300 bg-slate-100 p-0.5">
              <button
                type="button"
                data-testid="tx-category-analog"
                onClick={() => {
                  const first = ANALOG_TX_MODS[0];
                  onUpdateParams({
                    txCategory: 'analog',
                    ...(isDigitalMod
                      ? { modulationType: first.type, modulatorArch: first.arch }
                      : {}),
                  });
                  onSelectSignal('s_tx');
                }}
                className={`px-2 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  txCategory === 'analog'
                    ? 'bg-[#163458] text-white shadow-2xs'
                    : 'text-slate-700 hover:text-[#163458]'
                }`}
              >
                Analog
              </button>
              <button
                type="button"
                data-testid="tx-category-digital"
                onClick={() => {
                  const first = DIGITAL_TX_MODS[2]; // BPSK default
                  onUpdateParams({
                    txCategory: 'digital',
                    ...(!isDigitalMod
                      ? { modulationType: first.type, modulatorArch: first.arch }
                      : {}),
                  });
                  onSelectSignal('s_tx');
                }}
                className={`px-2 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  txCategory === 'digital'
                    ? 'bg-[#1d5bbf] text-white shadow-2xs'
                    : 'text-slate-700 hover:text-[#163458]'
                }`}
              >
                Digital
              </button>
            </div>
          </div>

          {/* Modulator Radio Grid */}
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2">
              {txCategory === 'digital' ? 'Digital Modulators' : 'Analog Modulators'}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {activeModList.map((item) => {
                const active = params.modulationType === item.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    data-testid={`tx-mod-${item.type}`}
                    onClick={() => {
                      onUpdateParams({
                        txCategory,
                        modulationType: item.type,
                        modulatorArch: item.arch,
                      });
                      onSelectSignal('s_tx');
                    }}
                    className={`px-2.5 py-2 rounded-lg border text-xs flex items-center gap-2 transition-colors ${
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
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Parameters */}
          <div className="flex flex-col gap-3 border-t border-slate-200 pt-3">
            <div className="text-xs font-semibold text-[#163458]">Parameters</div>

            {(params.modulationType === 'AM' || params.modulationType === 'DSB-LC') && (
              <SliderRow
                id="tx-mu"
                label="Modulation Index (μ)"
                value={params.amModIndex}
                min={0.1}
                max={1.6}
                step={0.05}
                unit=""
                affectedTarget="Transmitter Modulator"
                onChange={(v) => onUpdateParams({ amModIndex: v })}
              />
            )}

            {(params.modulationType === 'FM' || params.modulationType === 'FSK') && (
              <SliderRow
                id="tx-df"
                label="Freq Deviation (Δf)"
                value={params.fmFreqDeviation}
                min={10}
                max={180}
                step={2}
                unit="Hz"
                affectedTarget="Transmitter Modulator"
                onChange={(v) => onUpdateParams({ fmFreqDeviation: v })}
              />
            )}

            {params.modulationType === 'PM' && (
              <SliderRow
                id="tx-kp"
                label="Phase Sensitivity (k_p)"
                value={params.pmPhaseSensitivity}
                min={0.2}
                max={4.0}
                step={0.1}
                unit="rad/V"
                affectedTarget="Transmitter Modulator"
                onChange={(v) => onUpdateParams({ pmPhaseSensitivity: v })}
              />
            )}

            {isDigitalMod && (
              <SliderRow
                id="tx-bitrate"
                label="Bit Rate (R_b)"
                value={params.bitRateBps}
                min={10}
                max={200}
                step={5}
                unit="bps"
                affectedTarget="Digital Modulator"
                onChange={(v) => onUpdateParams({ bitRateBps: v })}
              />
            )}

            <FrequencyInputControl
              id="tx-rf-carrier"
              label="RF Carrier Frequency (f_c)"
              valueHz={actualCarrierHz}
              minHz={100}
              maxHz={100e9}
              presetsHz={RF_CARRIER_PRESETS_HZ}
              helperText={
                carrierModel.usesEquivalentModel
                  ? `Using complex-baseband/IF sim model (${Math.round(carrierModel.effectiveSimCarrierHz)} Hz)`
                  : 'Direct passband sampling active'
              }
              onChangeHz={(hz) => {
                onUpdateParams({
                  actualCarrierFreqHz: hz,
                  carrierFrequency: hz <= 1200 ? hz : params.carrierFrequency,
                  ...(hz >= 1e5 ? { rfCarrierFreqMHz: hz / 1e6 } : {}),
                });
              }}
            />

            <SliderRow
              id="tx-fm"
              label="f_m (Message Frequency)"
              value={params.messageFrequency}
              min={5}
              max={80}
              step={1}
              unit="Hz"
              affectedTarget="Baseband Input m(t)"
              onChange={(v) => onUpdateParams({ messageFrequency: v })}
            />

            <SliderRow
              id="tx-ac"
              label="A_c (Carrier Amplitude)"
              value={params.carrierAmplitude}
              min={0.5}
              max={4.0}
              step={0.1}
              unit="V"
              affectedTarget="Transmitter Modulator"
              onChange={(v) => onUpdateParams({ carrierAmplitude: v })}
            />
          </div>

          {/* Power Amp Section */}
          <div className="flex flex-col gap-2.5 border-t border-slate-200 pt-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#163458]">
              <ArrowRight className="w-3.5 h-3.5 text-[#1d5bbf]" />
              <span>Power Amp</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Class A', 'Class B', 'Class C'] as PowerAmpClass[]).map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => onUpdateParams({ powerAmpClass: cls })}
                  className={`px-2 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    params.powerAmpClass === cls
                      ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-semibold'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {cls}
                </button>
              ))}
            </div>
            <SliderRow
              id="tx-gain"
              label="Amplifier Gain"
              value={params.powerAmpGainDb}
              min={0}
              max={30}
              step={1}
              unit="dB"
              affectedTarget="Power Amplifier Output s_TX(t)"
              onChange={(v) => onUpdateParams({ powerAmpGainDb: v })}
            />
          </div>
        </div>
      </aside>

      {/* Right Column: Signal Flow Player + Transmitter Architecture Card + 2x2 Signal Analyzer */}
      <div
        data-testid="right-scroll-panel"
        className="lg:col-span-9 lg:h-full lg:overflow-y-auto lg:min-h-0 overscroll-contain flex flex-col gap-4 pr-0.5"
      >
        <SignalFlowPlayer
          title="Transmitter Signal Flow"
          stages={txStages}
          activeSignalId={selectedSignalId}
          onSelectStage={handleSelectStage}
          onPlayingStateChange={handlePlayingStateChange}
        />

        {/* Dynamic Input Recognition & Equivalent Frequency Banner */}
        <section
          data-testid="tx-input-banner"
          className="bg-white border border-slate-300/90 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2 text-[#13253b]">
            {params.waveform === 'video-scan' && uploadedVideo ? (
              <Film className="w-4 h-4 text-[#1d5bbf]" />
            ) : params.waveform === 'audio-voice' && uploadedAudio ? (
              <Volume2 className="w-4 h-4 text-[#1d5bbf]" />
            ) : isDigitalMod || params.inputMode === 'digital' ? (
              <Binary className="w-4 h-4 text-[#1d5bbf]" />
            ) : (
              <Radio className="w-4 h-4 text-[#1d5bbf]" />
            )}
            <span className="font-semibold">Detected Input:</span>
            <span className="font-mono text-[#1d5bbf]">{detectedInputLabel}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-600 tabular-nums">
            <span>Carrier: {formatFrequency(actualCarrierHz)}</span>
            {isDigitalMod && <span>Symbol Rate: {symbolRateBaud.toFixed(1)} Bd</span>}
            {params.waveform === 'audio-voice' && (
              <span>Audio Fs: {formatFrequency(params.audioSampleRateHz ?? 48000, 1)}</span>
            )}
            {params.waveform === 'video-scan' && (
              <span>Video: {(videoFrameSnapshot?.fpsEstimate ?? params.videoFps ?? 30).toFixed(0)} fps</span>
            )}
          </div>
        </section>

        {carrierModel.usesEquivalentModel && (
          <div
            data-testid="tx-equiv-carrier-badge"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="font-semibold">{carrierModel.modelLabel}</span>
            <span className="font-mono text-[11px]">
              λ ≈ {carrierModel.wavelengthM < 1 ? `${(carrierModel.wavelengthM * 100).toFixed(1)} cm` : `${carrierModel.wavelengthM.toFixed(2)} m`} · FSPL uses true {formatFrequency(actualCarrierHz)}
            </span>
          </div>
        )}

        <section className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-bold text-[#13253b]">
              {isDigitalMod ? 'Digital Transmitter Architecture' : 'Analog Transmitter Architecture'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('modulation')}
              className="text-xs font-semibold text-[#1d5bbf] hover:underline"
            >
              Open Detailed Modulator View →
            </button>
          </div>

          {/* Light-Theme Transmitter Block Diagram */}
          <div className="w-full overflow-x-auto bg-[#fafcfe] rounded-lg p-3 border border-slate-200">
            <svg viewBox="0 0 760 135" className="w-full min-w-[580px] h-auto select-none">
              <defs>
                <marker id="tx-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#163458" />
                </marker>
                <marker id="tx-arr-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d5bbf" />
                </marker>
              </defs>

              {/* Input label m(t) */}
              <g
                className="cursor-pointer"
                onClick={() => onSelectSignal('m_processed')}
                role="button"
                tabIndex={0}
                aria-label="Inspect Message m(t)"
              >
                <text
                  x="48"
                  y="58"
                  textAnchor="middle"
                  fill={isMsgActive ? '#1d5bbf' : '#13253b'}
                  fontSize="14"
                  fontWeight="700"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {isDigitalMod ? 'b_k' : 'm(t)'}
                </text>
                <text x="48" y="75" textAnchor="middle" fill="#64748b" fontSize="10" fontFamily="IBM Plex Sans, sans-serif">
                  {isDigitalMod ? '[Bits / Symbols]' : '[Message]'}
                </text>
                <line
                  x1="88"
                  y1="62"
                  x2="180"
                  y2="62"
                  stroke={isMsgActive ? '#1d5bbf' : '#163458'}
                  strokeWidth={isMsgActive ? '3' : '2'}
                  strokeDasharray={isMsgActive && isPlayingFlow ? '6 4' : undefined}
                  markerEnd={isMsgActive ? 'url(#tx-arr-active)' : 'url(#tx-arr)'}
                />
              </g>

              {/* Modulator Block */}
              <g
                className="cursor-pointer"
                onClick={() => onNavigate('modulation')}
                role="button"
                tabIndex={0}
                aria-label="Tune Modulator"
              >
                <rect
                  x="184"
                  y="28"
                  width="176"
                  height="66"
                  rx="10"
                  fill={isModActive ? '#eef5ff' : '#ffffff'}
                  stroke={isModActive ? '#1d5bbf' : '#163458'}
                  strokeWidth={isModActive ? '2.5' : '2'}
                />
                <text x="272" y="54" textAnchor="middle" fill="#1d5bbf" fontSize="14" fontWeight="700">
                  {isDigitalMod ? '01' : '∿'}
                </text>
                <text x="272" y="76" textAnchor="middle" fill="#13253b" fontSize="11" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
                  {params.modulationType} {isDigitalMod ? 'DIGITAL MOD' : 'MODULATOR'}
                </text>
                <rect x="218" y="102" width="108" height="20" rx="10" fill="#eef5ff" stroke="#bfdbfe" />
                <text x="272" y="115" textAnchor="middle" fill="#1d5bbf" fontSize="9.5" fontWeight="600">
                  Click to Tune / View
                </text>
              </g>

              {/* Wire between Modulator and Power Amplifier */}
              <g
                className="cursor-pointer"
                onClick={() => onSelectSignal('s_mod')}
                role="button"
                tabIndex={0}
                aria-label="Inspect Modulated Signal s(t)"
              >
                <line
                  x1="360"
                  y1="62"
                  x2="424"
                  y2="62"
                  stroke={isModActive ? '#1d5bbf' : '#163458'}
                  strokeWidth={isModActive ? '3' : '2'}
                  strokeDasharray={isModActive && isPlayingFlow ? '6 4' : undefined}
                  markerEnd={isModActive ? 'url(#tx-arr-active)' : 'url(#tx-arr)'}
                />
              </g>

              {/* Power Amplifier Block */}
              <g
                className="cursor-pointer"
                onClick={() => onSelectSignal('s_tx')}
                role="button"
                tabIndex={0}
                aria-label="Inspect Power Amplifier Output"
              >
                <rect
                  x="428"
                  y="28"
                  width="176"
                  height="66"
                  rx="10"
                  fill={isTxActive ? '#eef5ff' : '#ffffff'}
                  stroke={isTxActive ? '#1d5bbf' : '#163458'}
                  strokeWidth={isTxActive ? '2.5' : '2'}
                />
                <text x="516" y="54" textAnchor="middle" fill="#163458" fontSize="11" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
                  {params.powerAmpClass} · +{params.powerAmpGainDb} dB
                </text>
                <text x="516" y="76" textAnchor="middle" fill="#13253b" fontSize="11" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
                  POWER AMPLIFIER
                </text>
                <rect x="462" y="102" width="108" height="20" rx="10" fill="#eef5ff" stroke="#bfdbfe" />
                <text x="516" y="115" textAnchor="middle" fill="#1d5bbf" fontSize="9.5" fontWeight="600">
                  Click to Inspect
                </text>
              </g>

              {/* Output s(t) + Transmit Antenna */}
              <g
                className="cursor-pointer"
                onClick={() => onSelectSignal('s_tx')}
                role="button"
                tabIndex={0}
                aria-label="Inspect Transmitted Signal s(t)"
              >
                <line
                  x1="604"
                  y1="62"
                  x2="672"
                  y2="62"
                  stroke={isTxActive ? '#1d5bbf' : '#163458'}
                  strokeWidth={isTxActive ? '3' : '2'}
                  strokeDasharray={isTxActive && isPlayingFlow ? '6 4' : undefined}
                  markerEnd={isTxActive ? 'url(#tx-arr-active)' : 'url(#tx-arr)'}
                />
                <text x="640" y="48" textAnchor="middle" fill={isTxActive ? '#1d5bbf' : '#13253b'} fontSize="13" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
                  s(t)
                </text>
                <text x="640" y="80" textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="IBM Plex Sans, sans-serif">
                  [Transmitted]
                </text>
                {/* Antenna symbol */}
                <line x1="704" y1="26" x2="704" y2="66" stroke="#163458" strokeWidth="2.2" />
                <polygon points="692,26 716,26 704,44" fill="none" stroke="#163458" strokeWidth="2" />
                <path d="M 720 30 Q 730 40 720 50" fill="none" stroke="#1d5bbf" strokeWidth="1.8" />
                <path d="M 727 24 Q 741 40 727 56" fill="none" stroke="#1d5bbf" strokeWidth="1.5" opacity="0.65" />
              </g>
            </svg>
          </div>
        </section>

        <SignalAnalyzerWorkspace
          signal={activeSignal}
          minimalToolbar
          phasorLabel="Phase Domain / Constellation"
          waterfallLabel="Waterfall / Spectrum Spectrogram"
        />
      </div>
    </div>
  );
};

