import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Film, Maximize2, Minimize2, RotateCcw, Router, Volume2 } from 'lucide-react';
import { AudioPlayerPanel } from '../components/AudioPlayerPanel';
import { SliderRow } from '../components/ParameterPanel';
import { SignalFlowPlayer } from '../components/SignalFlowPlayer';
import type { VideoFrameSnapshot } from '../components/VideoAnalysisPanel';
import { FrequencyDomainPlot } from '../components/charts/FrequencyDomainPlot';
import { TimeDomainPlot } from '../components/charts/TimeDomainPlot';
import {
  processAudioThroughLink,
  simulateVideoFrameTransmission,
  type ConversionPipelineResult,
} from '../dsp/pipeline';
import type { DemodulatorArchitecture, SimulationParams, SimulationResult } from '../dsp/types';
import type { UploadedAudioAsset } from '../utils/audioUpload';
import { getSignalFlowStages, type SignalFlowStage } from '../utils/signalFlowStages';
import type { UploadedVideoAsset } from '../utils/videoUpload';
import type { NavTab } from './HomeView';

interface ReceiverViewProps {
  sim: SimulationResult;
  params: SimulationParams;
  pipeline?: ConversionPipelineResult;
  selectedSignalId: string;
  uploadedAudio?: UploadedAudioAsset | null;
  uploadedVideo?: UploadedVideoAsset | null;
  videoAudioBuffer?: AudioBuffer | null;
  videoFrameSnapshot?: VideoFrameSnapshot | null;
  onSelectSignal: (signalId: string) => void;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
  onResetParams: () => void;
  onNavigate: (tab: NavTab) => void;
}

const FM_DEMOD_RADIOS: Array<{ id: DemodulatorArchitecture; label: string }> = [
  { id: 'fm-foster-seeley', label: 'Frequency Discriminator' },
  { id: 'fm-ratio', label: 'Foster-Seeley Phase' },
  { id: 'fm-pll', label: 'PLL (Phase-Locked Loop)' },
];

const DIGITAL_DEMOD_RADIOS: Array<{ id: DemodulatorArchitecture; label: string }> = [
  { id: 'digital-ask-demod', label: 'ASK Demodulator' },
  { id: 'digital-fsk-demod', label: 'FSK Demodulator' },
  { id: 'digital-bpsk-demod', label: 'BPSK Demodulator' },
  { id: 'digital-dpsk-demod', label: 'DPSK Demodulator' },
  { id: 'digital-qpsk-demod', label: 'QPSK Demodulator' },
  { id: 'digital-qam-demod', label: 'QAM Demodulator' },
];

export const ReceiverView: React.FC<ReceiverViewProps> = ({
  sim,
  params,
  pipeline,
  selectedSignalId,
  uploadedAudio = null,
  uploadedVideo = null,
  videoAudioBuffer = null,
  videoFrameSnapshot = null,
  onSelectSignal,
  onUpdateParams,
  onResetParams,
  onNavigate,
}) => {
  const [expandedPlot, setExpandedPlot] = useState<'none' | 'received' | 'demod' | 'compare' | 'psd'>('none');
  const [isPlayingFlow, setIsPlayingFlow] = useState(false);
  const origVideoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rxVideoCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Build real playable reconstructed AudioBuffer from uploaded audio or embedded video audio
  const sourceAudioBuffer =
    params.waveform === 'video-scan'
      ? videoAudioBuffer
      : uploadedAudio?.buffer ?? null;

  const reconstructedAudioBuffer = useMemo(() => {
    if (!sourceAudioBuffer || typeof AudioBuffer === 'undefined') return null;
    try {
      const ch0 = sourceAudioBuffer.getChannelData(0);
      // Cap processing at 30 s so parameter drags stay instant in browser
      const maxLen = Math.min(ch0.length, Math.floor(sourceAudioBuffer.sampleRate * 30));
      const slice = ch0.subarray(0, maxLen);
      const processed = processAudioThroughLink(slice, sourceAudioBuffer.sampleRate, {
        targetSampleRateHz: params.samplingFreqHz ?? sourceAudioBuffer.sampleRate,
        quantizerBits: params.quantizerBits ?? 4,
        quantizationEnabled: params.inputMode === 'digital' && (params.quantizationEnabled ?? true),
        samplingEnabled: params.inputMode === 'digital' && (params.samplingEnabled ?? true),
        snrDb: params.snrDb,
        noiseEnabled: params.noiseEnabled,
        modulationType: params.modulationType,
        seed: params.noiseSeed,
        idealChannelEnabled: params.idealChannelEnabled,
      });
      const buf = new AudioBuffer({
        length: processed.length,
        numberOfChannels: 1,
        sampleRate: sourceAudioBuffer.sampleRate,
      });
      buf.getChannelData(0).set(processed);
      return buf;
    } catch {
      return null;
    }
  }, [
    sourceAudioBuffer,
    params.samplingFreqHz,
    params.quantizerBits,
    params.inputMode,
    params.quantizationEnabled,
    params.samplingEnabled,
    params.snrDb,
    params.noiseEnabled,
    params.modulationType,
    params.noiseSeed,
    params.idealChannelEnabled,
  ]);

  // Simulate video frame transmission across channel for Original vs Reconstructed comparison
  const videoTxResult = useMemo(() => {
    if (!videoFrameSnapshot) return null;
    const procW = videoFrameSnapshot.procWidth ?? videoFrameSnapshot.size;
    const procH = videoFrameSnapshot.procHeight ?? videoFrameSnapshot.size;
    return simulateVideoFrameTransmission(
      videoFrameSnapshot.lumaPixels,
      params.snrDb,
      params.noiseEnabled,
      params.quantizerBits ?? 6,
      params.noiseSeed,
      {
        idealChannelEnabled: params.idealChannelEnabled,
        impairmentMode: params.videoImpairmentMode ?? 'pixel-noise',
        width: procW,
        height: procH,
      }
    );
  }, [
    videoFrameSnapshot,
    params.snrDb,
    params.noiseEnabled,
    params.quantizerBits,
    params.noiseSeed,
    params.idealChannelEnabled,
    params.videoImpairmentMode,
  ]);

  useEffect(() => {
    if (!videoFrameSnapshot || !videoTxResult) return;
    const w = videoFrameSnapshot.procWidth ?? videoFrameSnapshot.size;
    const h = videoFrameSnapshot.procHeight ?? videoFrameSnapshot.size;
    const paint = (canvas: HTMLCanvasElement | null, pixels: Float64Array) => {
      if (!canvas) return;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const img = ctx.createImageData(w, h);
      const count = w * h;
      for (let i = 0; i < count && i < pixels.length; i++) {
        const v = Math.max(0, Math.min(255, Math.round(pixels[i] * 255)));
        const idx = i * 4;
        img.data[idx] = v;
        img.data[idx + 1] = v;
        img.data[idx + 2] = v;
        img.data[idx + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    };
    paint(origVideoCanvasRef.current, videoFrameSnapshot.lumaPixels);
    paint(rxVideoCanvasRef.current, videoTxResult.received);
  }, [videoFrameSnapshot, videoTxResult]);

  const rxStages = useMemo(
    () => getSignalFlowStages('receiver', params.modulationType),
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

  const rxSignal = sim.signals.r_received;
  const ampSignal = sim.signals.rx_rf_amp;
  const recoveredSignal = sim.signals.m_recovered;
  const thdEst = Math.max(0.2, (1 - Math.max(0, sim.metrics.reconstructionCorrelation)) * 18);

  const isRxInActive = selectedSignalId === 'r_received';
  const isRfAmpActive = selectedSignalId === 'rx_rf_amp';
  const isDemodActive = selectedSignalId === 'm_recovered';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch lg:flex-1 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Left Sidebar: Receiver */}
      <aside
        data-testid="left-scroll-panel"
        className="lg:col-span-3 lg:h-full lg:min-h-0 bg-white border border-slate-300/90 rounded-xl overflow-hidden shadow-2xs flex flex-col"
      >
        <div className="bg-[#163458] text-white px-4 py-2.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ArrowRight className="w-3.5 h-3.5 text-sky-300" />
            <span>Receiver</span>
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
            <Router className="w-4 h-4 text-sky-200" />
          </div>
        </div>

        <div className="p-4 flex flex-col gap-4 flex-1 min-h-0 lg:overflow-y-auto overscroll-contain">
          <div className="flex flex-col gap-3">
            <div className="text-xs font-semibold text-[#163458]">Receiver Parameters</div>

            <SliderRow
              id="rx-rf-gain"
              label="RF Gain"
              value={params.rfGainDb}
              min={0}
              max={45}
              step={1}
              unit="dB"
              affectedTarget="Receiver RF Front-End"
              onChange={(v) => onUpdateParams({ rfGainDb: v })}
            />

            <SliderRow
              id="rx-if-gain"
              label="IF Gain"
              value={params.ifGainDb}
              min={0}
              max={60}
              step={1}
              unit="dB"
              affectedTarget="Receiver IF Stage"
              onChange={(v) => onUpdateParams({ ifGainDb: v })}
            />

            <SliderRow
              id="rx-sens"
              label="Sensitivity"
              value={params.rxSensitivityDbm}
              min={-120}
              max={-40}
              step={1}
              unit="dBm"
              affectedTarget="Receiver Link Margin"
              onChange={(v) => onUpdateParams({ rxSensitivityDbm: v })}
            />

            <div className="flex items-center justify-between text-xs pt-1">
              <span className="font-medium text-slate-700">AGC (Auto Gain Control)</span>
              <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={params.agcEnabled}
                  onChange={(e) => onUpdateParams({ agcEnabled: e.target.checked })}
                  className="accent-[#1d5bbf]"
                />
                <span>Enabled</span>
              </label>
            </div>

            <SliderRow
              id="rx-nf"
              label="Noise Figure"
              value={params.noiseFigureDb}
              min={1}
              max={15}
              step={0.5}
              unit="dB"
              affectedTarget="Receiver SNR"
              onChange={(v) => onUpdateParams({ noiseFigureDb: v })}
            />
          </div>

          {/* Demodulator Section */}
          <div className="flex flex-col gap-2.5 border-t border-slate-200 pt-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#163458]">
              <ArrowRight className="w-3.5 h-3.5 text-[#1d5bbf]" />
              <span>Demodulator</span>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={params.matchTxModulation}
                onChange={(e) => onUpdateParams({ matchTxModulation: e.target.checked })}
                className="accent-[#1d5bbf]"
              />
              <span>Match Transmitter Modulation</span>
            </label>

            <div className="text-xs font-semibold text-slate-700 mt-1">FM Demodulators (If FM)</div>
            <div className="flex flex-col gap-1.5">
              {FM_DEMOD_RADIOS.map((opt) => {
                const active = params.demodulatorArch === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateParams({
                        demodulatorArch: opt.id,
                        matchTxModulation: false,
                      })
                    }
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
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="text-xs font-semibold text-slate-700 mt-2">Digital Demodulators</div>
            <div className="grid grid-cols-2 gap-1.5">
              {DIGITAL_DEMOD_RADIOS.map((opt) => {
                const active = params.demodulatorArch === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateParams({
                        demodulatorArch: opt.id,
                        matchTxModulation: false,
                      })
                    }
                    className={`px-2 py-1.5 rounded-lg border text-[11px] text-center transition-colors ${
                      active
                        ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-semibold'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label.replace(' Demodulator', '')}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </aside>

      {/* Right Column: Signal Flow Player + Top 3 Cards + Bottom 2 Cards */}
      <div
        data-testid="right-scroll-panel"
        className="lg:col-span-9 lg:h-full lg:overflow-y-auto lg:min-h-0 overscroll-contain flex flex-col gap-4 pr-0.5"
      >
        <SignalFlowPlayer
          title="Receiver Signal Flow"
          stages={rxStages}
          activeSignalId={selectedSignalId}
          onSelectStage={handleSelectStage}
          onPlayingStateChange={handlePlayingStateChange}
        />

        {expandedPlot !== 'none' ? (
          <section className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-bold text-[#13253b]">
                {expandedPlot === 'received' && 'Received Signal (r(t))'}
                {expandedPlot === 'demod' && 'Demodulated Output (m̂(t))'}
                {expandedPlot === 'compare' && 'Original Output Comparison: m̂(t) vs. Original m(t)'}
                {expandedPlot === 'psd' && 'Output Spectrum / PSD'}
              </h2>
              <button
                type="button"
                onClick={() => setExpandedPlot('none')}
                aria-label="Restore receiver grid"
                className="p-1.5 rounded border border-slate-200 bg-slate-50 text-slate-600 hover:text-[#163458]"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            </div>
            {expandedPlot === 'received' && <TimeDomainPlot signal={isRfAmpActive ? ampSignal : rxSignal} heightClass="h-80" />}
            {expandedPlot === 'demod' && (
              <TimeDomainPlot signal={{ ...recoveredSignal, referenceSamples: undefined }} heightClass="h-80" />
            )}
            {expandedPlot === 'compare' && <TimeDomainPlot signal={recoveredSignal} heightClass="h-80" />}
            {expandedPlot === 'psd' && <FrequencyDomainPlot signal={recoveredSignal} heightClass="h-80" />}
          </section>
        ) : (
          <>
            {/* Top Row: Receiver Architecture | Received Signal r(t) | Demodulated Output m̂(t) */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
              <section className="md:col-span-6 bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[14px] font-bold text-[#13253b]">Receiver Architecture</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('demodulation')}
                    className="text-xs font-semibold text-[#1d5bbf] hover:underline"
                  >
                    Open Demodulator →
                  </button>
                </div>

                <div className="w-full overflow-x-auto bg-[#fafcfe] rounded-lg p-3 border border-slate-200 flex-1 flex items-center">
                  <svg viewBox="0 0 470 150" className="w-full min-w-[360px] h-auto select-none">
                    <defs>
                      <marker id="rx-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#163458" />
                      </marker>
                      <marker id="rx-arr-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d5bbf" />
                      </marker>
                    </defs>

                    {/* Receive Antenna */}
                    <g
                      className="cursor-pointer"
                      onClick={() => onSelectSignal('r_received')}
                      role="button"
                      tabIndex={0}
                      aria-label="Inspect Received Signal r(t)"
                    >
                      <line x1="28" y1="30" x2="28" y2="74" stroke="#163458" strokeWidth="2" />
                      <polygon points="18,30 38,30 28,44" fill="none" stroke="#163458" strokeWidth="1.8" />
                      <text
                        x="54"
                        y="54"
                        textAnchor="middle"
                        fill={isRxInActive ? '#1d5bbf' : '#13253b'}
                        fontSize="13"
                        fontWeight="700"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        r(t)
                      </text>
                      <line
                        x1="28"
                        y1="74"
                        x2="94"
                        y2="74"
                        stroke={isRxInActive ? '#1d5bbf' : '#163458'}
                        strokeWidth={isRxInActive ? '2.8' : '1.8'}
                        strokeDasharray={isRxInActive && isPlayingFlow ? '6 4' : undefined}
                        markerEnd={isRxInActive ? 'url(#rx-arr-active)' : 'url(#rx-arr)'}
                      />
                    </g>

                    {/* AMP / RF AMPLIFIER */}
                    <g
                      className="cursor-pointer"
                      onClick={() => onSelectSignal('rx_rf_amp')}
                      role="button"
                      tabIndex={0}
                      aria-label="Inspect RF Amplifier Stage"
                    >
                      <rect
                        x="98"
                        y="42"
                        width="122"
                        height="62"
                        rx="8"
                        fill={isRfAmpActive ? '#eef5ff' : '#ffffff'}
                        stroke={isRfAmpActive ? '#1d5bbf' : '#163458'}
                        strokeWidth={isRfAmpActive ? '2.4' : '1.8'}
                      />
                      <polygon points="148,54 148,74 170,64" fill="none" stroke="#1d5bbf" strokeWidth="1.8" />
                      <text x="159" y="88" textAnchor="middle" fill="#13253b" fontSize="9.5" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
                        AMP / RF AMPLIFIER
                      </text>
                      <rect x="114" y="114" width="90" height="19" rx="9.5" fill="#eef5ff" stroke="#bfdbfe" />
                      <text x="159" y="127" textAnchor="middle" fill="#1d5bbf" fontSize="8.5" fontWeight="600">
                        Click to Inspect
                      </text>
                    </g>

                    <line
                      x1="220"
                      y1="74"
                      x2="254"
                      y2="74"
                      stroke={isRfAmpActive ? '#1d5bbf' : '#163458'}
                      strokeWidth={isRfAmpActive ? '2.8' : '1.8'}
                      strokeDasharray={isRfAmpActive && isPlayingFlow ? '6 4' : undefined}
                      markerEnd={isRfAmpActive ? 'url(#rx-arr-active)' : 'url(#rx-arr)'}
                    />

                    {/* DEMODULATOR */}
                    <g
                      className="cursor-pointer"
                      onClick={() => onNavigate('demodulation')}
                      role="button"
                      tabIndex={0}
                      aria-label="Tune Demodulator"
                    >
                      <rect
                        x="258"
                        y="42"
                        width="126"
                        height="62"
                        rx="8"
                        fill={isDemodActive ? '#eef5ff' : '#ffffff'}
                        stroke={isDemodActive ? '#1d5bbf' : '#163458'}
                        strokeWidth={isDemodActive ? '2.4' : '1.8'}
                      />
                      <text x="321" y="68" textAnchor="middle" fill="#1d5bbf" fontSize="14" fontWeight="700">
                        ∿
                      </text>
                      <text x="321" y="88" textAnchor="middle" fill="#13253b" fontSize="10" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
                        DEMODULATOR
                      </text>
                      <rect x="274" y="114" width="94" height="19" rx="9.5" fill="#eef5ff" stroke="#bfdbfe" />
                      <text x="321" y="127" textAnchor="middle" fill="#1d5bbf" fontSize="8.5" fontWeight="600">
                        Tune Demodulator
                      </text>
                    </g>

                    {/* Recovered Output */}
                    <g
                      className="cursor-pointer"
                      onClick={() => onSelectSignal('m_recovered')}
                      role="button"
                      tabIndex={0}
                      aria-label="Inspect Recovered Signal m_hat(t)"
                    >
                      <line
                        x1="384"
                        y1="74"
                        x2="416"
                        y2="74"
                        stroke={isDemodActive ? '#1d5bbf' : '#163458'}
                        strokeWidth={isDemodActive ? '2.8' : '1.8'}
                        strokeDasharray={isDemodActive && isPlayingFlow ? '6 4' : undefined}
                        markerEnd={isDemodActive ? 'url(#rx-arr-active)' : 'url(#rx-arr)'}
                      />
                      <text
                        x="438"
                        y="68"
                        textAnchor="middle"
                        fill={isDemodActive ? '#1d5bbf' : '#13253b'}
                        fontSize="13"
                        fontWeight="700"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        m̂(t)
                      </text>
                      <text x="438" y="84" textAnchor="middle" fill="#64748b" fontSize="8">
                        [Recovered]
                      </text>
                    </g>
                  </svg>
                </div>
              </section>

              <section className="md:col-span-3 bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2">
                <div className="flex items-center justify-between gap-1">
                  <h2 className="text-[13.5px] font-bold text-[#13253b]">
                    {isRfAmpActive ? 'RF Amp Output (r_RF(t))' : 'Received Signal (r(t))'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setExpandedPlot('received')}
                    aria-label="Expand Received Signal"
                    className="p-1 rounded border border-slate-200 bg-slate-50 text-slate-500 hover:text-[#163458]"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <TimeDomainPlot signal={isRfAmpActive ? ampSignal : rxSignal} heightClass="h-44" compact />
              </section>

              <section className="md:col-span-3 bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2">
                <div className="flex items-center justify-between gap-1">
                  <h2 className="text-[13.5px] font-bold text-[#13253b]">Demodulated Output (m̂(t))</h2>
                  <button
                    type="button"
                    onClick={() => setExpandedPlot('demod')}
                    aria-label="Expand Demodulated Output"
                    className="p-1 rounded border border-slate-200 bg-slate-50 text-slate-500 hover:text-[#163458]"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <TimeDomainPlot
                  signal={{ ...recoveredSignal, referenceSamples: undefined }}
                  heightClass="h-44"
                  compact
                />
              </section>
            </div>

            {/* Bottom Row: Original Output Comparison + Output Spectrum / PSD */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <section className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-[#13253b]">Original Output comparison</h2>
                    <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3 border-t-2 border-dashed border-orange-500 inline-block" />
                        Original Input m(t)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3 border-t-2 border-emerald-600 inline-block" />
                        Recovered m̂(t) (ρ={(sim.metrics.reconstructionCorrelation * 100).toFixed(0)}%)
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedPlot('compare')}
                    aria-label="Expand Original Output comparison"
                    className="p-1 rounded border border-slate-200 bg-slate-50 text-slate-500 hover:text-[#163458]"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <TimeDomainPlot signal={recoveredSignal} heightClass="h-52" compact />
              </section>

              <section className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-[#13253b]">Output Spectrum / PSD</h2>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-600 mt-0.5">
                      <span>SNR: {sim.metrics.postDetectionSnrDb.toFixed(1)} dB</span>
                      <span>Harmonic Distortion: {thdEst.toFixed(1)}%</span>
                      {pipeline?.pcmResult && <span>BER: {(pipeline.ber * 100).toFixed(2)}%</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedPlot('psd')}
                    aria-label="Expand Output Spectrum"
                    className="p-1 rounded border border-slate-200 bg-slate-50 text-slate-500 hover:text-[#163458]"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <FrequencyDomainPlot signal={recoveredSignal} heightClass="h-52" compact />
              </section>
            </div>

            {/* Playable Reconstructed Audio Output when audio/video audio is present */}
            {reconstructedAudioBuffer && (
              <section
                data-testid="receiver-audio-output"
                className="flex flex-col gap-2"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[#163458] px-1">
                  <Volume2 className="w-4 h-4 text-[#1d5bbf]" />
                  <span>
                    Reconstructed Audio Output ({params.noiseEnabled ? `SNR ${params.snrDb.toFixed(1)} dB` : 'Noise Off'}
                    {params.inputMode === 'digital' ? ` · ${params.quantizerBits ?? 4}-bit PCM` : ''})
                  </span>
                </div>
                <AudioPlayerPanel
                  allowUpload={false}
                  title="Received / Reconstructed Audio Signal"
                  subtitle="Listen to the audio after simulated channel noise (and sampling/quantization when Digital Communication mode is active)."
                  externalBuffer={reconstructedAudioBuffer}
                  externalLabel={
                    uploadedVideo && params.waveform === 'video-scan'
                      ? `${uploadedVideo.name} (Reconstructed Embedded Audio)`
                      : `${uploadedAudio?.fileName ?? 'Audio'} (Reconstructed)`
                  }
                  externalFormat="audio/pcm-float32"
                />
              </section>
            )}

            {/* Original vs Reconstructed Video Frame Comparison (Aspect-Ratio Preserving) */}
            {uploadedVideo && videoFrameSnapshot && videoTxResult && (
              <section
                data-testid="receiver-video-comparison"
                className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Film className="w-4 h-4 text-[#1d5bbf]" />
                    <h2 className="text-[14px] font-bold text-[#13253b]">
                      Original vs. Reconstructed Video Frame
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        videoTxResult.mode === 'ideal'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {videoTxResult.mode === 'ideal' ? 'IDEAL' : videoTxResult.mode}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-slate-700">
                    <span>
                      PSNR:{' '}
                      <strong className="text-[#1d5bbf]">
                        {videoTxResult.mode === 'ideal' ? '∞ dB' : `${videoTxResult.psnrDb.toFixed(1)} dB`}
                      </strong>
                    </span>
                    <span>MSE: <strong>{videoTxResult.mse.toExponential(2)}</strong></span>
                    {videoTxResult.bitErrors > 0 && <span>Bit Err: <strong>{videoTxResult.bitErrors}</strong></span>}
                    {videoTxResult.packetLossPct > 0 && (
                      <span>Loss: <strong>{videoTxResult.packetLossPct.toFixed(1)}%</strong></span>
                    )}
                    <span>
                      {videoFrameSnapshot.width}×{videoFrameSnapshot.height} →{' '}
                      {videoFrameSnapshot.procWidth ?? videoFrameSnapshot.size}×
                      {videoFrameSnapshot.procHeight ?? videoFrameSnapshot.size}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col items-center gap-1.5 rounded-lg border border-slate-200 bg-[#fafcfe] p-3">
                    <span className="text-xs font-semibold text-[#163458]">
                      Original Frame ({videoFrameSnapshot.procWidth ?? videoFrameSnapshot.size}×
                      {videoFrameSnapshot.procHeight ?? videoFrameSnapshot.size})
                    </span>
                    <canvas
                      ref={origVideoCanvasRef}
                      className="max-w-full max-h-64 w-auto h-auto rounded border border-slate-300 object-contain"
                    />
                  </div>
                  <div className="flex flex-col items-center gap-1.5 rounded-lg border border-slate-200 bg-[#fafcfe] p-3">
                    <span className="text-xs font-semibold text-[#163458]">
                      Received Frame (
                      {params.idealChannelEnabled
                        ? 'IDEAL Bypass'
                        : `${params.quantizerBits ?? 6}-bit · ${params.noiseEnabled ? `${params.snrDb.toFixed(1)} dB` : 'Clean'}`}
                      )
                    </span>
                    <canvas
                      ref={rxVideoCanvasRef}
                      className="max-w-full max-h-64 w-auto h-auto rounded border border-slate-300 object-contain"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  Modeling note: Aspect-ratio-preserving adaptive luminance frame ({videoFrameSnapshot.procWidth ?? videoFrameSnapshot.size}×{videoFrameSnapshot.procHeight ?? videoFrameSnapshot.size} px from {videoFrameSnapshot.width}×{videoFrameSnapshot.height} px source) is impaired strictly by the active channel model ({videoTxResult.mode}).
                </p>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
};

