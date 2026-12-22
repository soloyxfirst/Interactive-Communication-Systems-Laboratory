import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AudioPlayerPanel, type AudioPlayerControlHandle } from '../components/AudioPlayerPanel';
import { useParameterHighlight } from '../components/NumericSliderControl';
import { ParameterPanel } from '../components/ParameterPanel';
import { SamplingConversionPanel } from '../components/SamplingConversionPanel';
import { SignalAnalyzerWorkspace } from '../components/SignalAnalyzerWorkspace';
import { SignalFlowPlayer } from '../components/SignalFlowPlayer';
import { VideoAnalysisPanel, type VideoFrameSnapshot } from '../components/VideoAnalysisPanel';
import type { NotebookLmAudioMeta } from '../dsp/exportUtils';
import type { ConversionPipelineResult } from '../dsp/pipeline';
import type { SimulationParams, SimulationResult } from '../dsp/types';
import type { UploadedAudioAsset } from '../utils/audioUpload';
import { getSignalFlowStages, type SignalFlowStage } from '../utils/signalFlowStages';
import type { UploadedVideoAsset } from '../utils/videoUpload';
import type { NavTab } from './HomeView';

interface InputViewProps {
  sim: SimulationResult;
  params: SimulationParams;
  pipeline: ConversionPipelineResult;
  selectedSignalId: string;
  uploadedAudio: UploadedAudioAsset | null;
  uploadedVideo: UploadedVideoAsset | null;
  onAcceptAudio: (asset: UploadedAudioAsset) => void;
  onAcceptVideo: (asset: UploadedVideoAsset, waveformSamples: Float64Array) => void;
  onRemoveVideo: () => void;
  onVideoAudioDecoded?: (buffer: AudioBuffer | null) => void;
  onFrameSnapshot?: (snapshot: VideoFrameSnapshot) => void;
  onAudioMetaLoaded?: (meta: NotebookLmAudioMeta) => void;
  onSelectSignal: (signalId: string) => void;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
  onResetParams: () => void;
  onNavigate?: (tab: NavTab) => void;
}

export const InputView: React.FC<InputViewProps> = ({
  sim,
  params,
  pipeline,
  selectedSignalId,
  uploadedAudio,
  uploadedVideo,
  onAcceptAudio,
  onAcceptVideo,
  onRemoveVideo,
  onVideoAudioDecoded,
  onFrameSnapshot,
  onAudioMetaLoaded,
  onSelectSignal,
  onUpdateParams,
  onResetParams,
  onNavigate,
}) => {
  const { activeLabel, activeTarget } = useParameterHighlight();
  const audioControlRef = useRef<AudioPlayerControlHandle | null>(null);
  const [videoAudioBuffer, setVideoAudioBuffer] = useState<AudioBuffer | null>(null);
  const [videoAudioStatus, setVideoAudioStatus] = useState<'idle' | 'loading' | 'ready' | 'none'>('idle');
  const [videoAudioMessage, setVideoAudioMessage] = useState<string>('');
  const [videoAudioTimeSec, setVideoAudioTimeSec] = useState<number>(0);
  const [realAudioPlaying, setRealAudioPlaying] = useState<boolean>(false);

  const inputStages = useMemo(
    () => getSignalFlowStages('input', params.modulationType),
    [params.modulationType]
  );

  const activeSignal =
    selectedSignalId === 'm_processed' ? sim.signals.m_processed : sim.signals.m_raw;

  const handleSelectStage = useCallback(
    (stage: SignalFlowStage) => {
      onSelectSignal(stage.signalId);
    },
    [onSelectSignal]
  );

  const handleVideoAudioDecoded = useCallback(
    (buf: AudioBuffer | null, status: 'loading' | 'ready' | 'none', message?: string) => {
      setVideoAudioBuffer(buf);
      setVideoAudioStatus(status);
      setVideoAudioMessage(message ?? '');
      onVideoAudioDecoded?.(status === 'ready' ? buf : null);
      if (status !== 'ready') {
        setRealAudioPlaying(false);
        setVideoAudioTimeSec(0);
      }
    },
    [onVideoAudioDecoded]
  );

  const handleAudioPlaybackState = useCallback(
    (st: { isPlaying: boolean; isPaused: boolean; currentTimeSec: number; durationSec: number }) => {
      setRealAudioPlaying(st.isPlaying);
      if (params.waveform === 'video-scan') {
        setVideoAudioTimeSec(st.currentTimeSec);
      }
    },
    [params.waveform]
  );

  const externalAudioOverride = useMemo(() => {
    if (params.waveform === 'video-scan' && uploadedVideo) {
      if (videoAudioStatus === 'ready' && videoAudioBuffer) {
        return {
          isPlaying: realAudioPlaying,
          label: 'Play Video Audio',
          disabled: false,
          statusMessage: null,
          onToggle: () => audioControlRef.current?.togglePlay(),
        };
      }
      return {
        isPlaying: false,
        label: videoAudioStatus === 'loading' ? 'Decoding Audio...' : 'No Video Audio',
        disabled: true,
        statusMessage:
          videoAudioMessage || 'No decodable embedded audio track found in this video container.',
        onToggle: () => {},
      };
    }
    if (params.waveform === 'audio-voice' && uploadedAudio) {
      return {
        isPlaying: realAudioPlaying,
        label: 'Play Uploaded Audio',
        disabled: false,
        statusMessage: null,
        onToggle: () => audioControlRef.current?.togglePlay(),
      };
    }
    return undefined;
  }, [
    params.waveform,
    uploadedVideo,
    videoAudioStatus,
    videoAudioBuffer,
    videoAudioMessage,
    uploadedAudio,
    realAudioPlaying,
  ]);

  // Build individual tone preview paths when multitone is active
  const multitonePreviews = useMemo(() => {
    if (params.waveform !== 'multitone') return [];
    const colors = ['#1d5bbf', '#0f766e', '#d97706'];
    const numPts = 120;
    const windowSec = 0.25;
    const maxAmp = Math.max(
      1,
      ...params.multitoneTones.map((t) => Math.abs(t.amplitude))
    );
    return params.multitoneTones.map((tone, idx) => {
      const pts: string[] = [];
      for (let i = 0; i < numPts; i++) {
        const t = (i / (numPts - 1)) * windowSec;
        const yVal =
          tone.amplitude *
          Math.cos(2 * Math.PI * tone.frequency * t + (tone.phaseDeg * Math.PI) / 180);
        const x = 6 + (i / (numPts - 1)) * 188;
        const y = 30 - (yVal / maxAmp) * 22;
        pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      }
      return {
        idx: idx + 1,
        tone,
        color: colors[idx],
        points: pts.join(' '),
      };
    });
  }, [params.waveform, params.multitoneTones]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch lg:flex-1 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Left Independent Scrollable Message Input Sidebar */}
      <div
        data-testid="left-scroll-panel"
        className="lg:col-span-3 lg:h-full lg:min-h-0 flex flex-col lg:overflow-hidden"
      >
        <ParameterPanel
          params={params}
          focusSection="source"
          headerTitle="Message Input"
          uploadedVideo={uploadedVideo}
          onAcceptAudio={onAcceptAudio}
          onAcceptVideo={onAcceptVideo}
          onRemoveVideo={onRemoveVideo}
          onChange={onUpdateParams}
          onReset={onResetParams}
        />
      </div>

      {/* Right Independent Scrollable Signal Workspace */}
      <div
        data-testid="right-scroll-panel"
        className="lg:col-span-9 lg:h-full lg:overflow-y-auto lg:min-h-0 overscroll-contain flex flex-col gap-4 lg:pr-1"
      >
        {/* Top Analog / Digital Communication Mode Bar */}
        <section
          data-testid="input-mode-switch"
          className="bg-white border border-slate-300/90 rounded-xl px-3.5 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#13253b]">Input Signal Pathway:</span>
            <div className="inline-flex rounded-lg border border-slate-300 p-0.5 bg-slate-100">
              <button
                type="button"
                data-testid="input-mode-analog"
                onClick={() => onUpdateParams({ inputMode: 'analog' })}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                  (params.inputMode ?? 'analog') === 'analog'
                    ? 'bg-[#163458] text-white shadow-2xs'
                    : 'text-slate-700 hover:text-[#163458]'
                }`}
              >
                Analog Input
              </button>
              <button
                type="button"
                data-testid="input-mode-digital"
                onClick={() => onUpdateParams({ inputMode: 'digital' })}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                  params.inputMode === 'digital'
                    ? 'bg-[#1d5bbf] text-white shadow-2xs'
                    : 'text-slate-700 hover:text-[#163458]'
                }`}
              >
                Digital Communication (ADC / PCM)
              </button>
            </div>
          </div>
          <span className="text-[11px] text-slate-600">
            {params.inputMode === 'digital'
              ? 'Sampling → Quantization → Binary PCM encoding active before digital modulation.'
              : 'Direct continuous-time / multimedia baseband feed to transmitter.'}
          </span>
        </section>

        <SignalFlowPlayer
          title="Input Stage Flow"
          stages={inputStages}
          activeSignalId={activeSignal.metadata.id}
          onSelectStage={handleSelectStage}
        />

        {params.inputMode === 'digital' && (
          <SamplingConversionPanel
            params={params}
            pipeline={pipeline}
            onUpdateParams={onUpdateParams}
            onSendToTransmitter={() => {
              const isDig = ['ASK', 'FSK', 'BPSK', 'DPSK', 'QPSK', 'PSK', 'QAM'].includes(
                params.modulationType
              );
              onUpdateParams({
                txCategory: 'digital',
                modulationType: isDig ? params.modulationType : 'BPSK',
                modulatorArch: isDig ? params.modulatorArch : 'digital-bpsk',
              });
              onNavigate?.('transmitter');
            }}
          />
        )}

        {activeLabel && (
          <div
            data-testid="active-param-banner"
            className="rounded-xl border border-[#1d5bbf]/40 bg-[#eef5ff] px-3.5 py-2 text-xs text-[#163458] flex flex-wrap items-center justify-between gap-2"
          >
            <div>
              <span className="font-semibold">Adjusting {activeLabel}</span>
              {activeTarget && (
                <span className="font-mono text-[#1d5bbf] ml-2">→ {activeTarget}</span>
              )}
            </div>
            <span className="font-mono text-[11px] text-slate-600">
              {activeSignal.metadata.equation}
            </span>
          </div>
        )}

        {params.waveform === 'multitone' && (
          <section
            data-testid="multitone-breakdown"
            className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-bold text-[#13253b]">
                  3-Tone Multitone Synthesis Breakdown
                </h2>
                <p className="text-xs font-mono text-[#1d5bbf] mt-0.5">
                  {sim.signals.m_raw.metadata.equation}
                </p>
              </div>
              <span className="text-xs font-mono text-slate-600">
                Combined BW ≈ {sim.signals.m_raw.metadata.bandwidthHz?.toFixed(0)} Hz
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {multitonePreviews.map((item) => (
                <div
                  key={item.idx}
                  className="rounded-lg border border-slate-200 bg-[#fafcfe] p-2.5 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#13253b]">Tone {item.idx}</span>
                    <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                      {item.tone.amplitude.toFixed(1)}V · {item.tone.frequency}Hz · {item.tone.phaseDeg}°
                    </span>
                  </div>
                  <svg viewBox="0 0 200 60" className="w-full h-14">
                    <line x1="6" y1="30" x2="194" y2="30" stroke="#cbd5e1" strokeWidth="1" />
                    <polyline
                      fill="none"
                      stroke={item.color}
                      strokeWidth="1.8"
                      points={item.points}
                    />
                  </svg>
                </div>
              ))}
            </div>
          </section>
        )}

        {params.waveform === 'audio-voice' && (
          <AudioPlayerPanel
            controlRef={audioControlRef}
            uploadedAudio={uploadedAudio}
            onPlaybackStateChange={handleAudioPlaybackState}
            onAudioLoaded={(meta, previewSamples, _origBuf, asset) => {
              onAudioMetaLoaded?.(meta);
              onAcceptAudio(asset);
              onUpdateParams({
                waveform: 'audio-voice',
                customAudioSamples: previewSamples,
                customAudioLabel: meta.fileName,
              });
            }}
          />
        )}

        {params.waveform === 'video-scan' && uploadedVideo && (
          <>
            <VideoAnalysisPanel
              uploadedVideo={uploadedVideo}
              onVideoAudioDecoded={handleVideoAudioDecoded}
              onFrameSnapshot={onFrameSnapshot}
              externalAudioTimeSec={videoAudioBuffer ? videoAudioTimeSec : null}
              muteVideoElement={true}
            />
            <AudioPlayerPanel
              controlRef={audioControlRef}
              allowUpload={false}
              title="Embedded Video Audio — Time-Domain Playback & Analysis"
              subtitle="Plays the original audio track embedded in the uploaded video at true 1× speed."
              externalBuffer={videoAudioBuffer}
              externalLabel={`${uploadedVideo.name} (Embedded Audio)`}
              externalFormat={uploadedVideo.mimeType}
              externalError={
                videoAudioStatus === 'none'
                  ? videoAudioMessage ||
                    'This uploaded video contains no decodable embedded audio track.'
                  : null
              }
              emptyMessage={
                videoAudioStatus === 'loading'
                  ? 'Extracting and decoding the embedded audio track from the uploaded video...'
                  : 'No embedded audio track available for this video file.'
              }
              onPlaybackStateChange={handleAudioPlaybackState}
            />
          </>
        )}

        <SignalAnalyzerWorkspace
          signal={activeSignal}
          availableSignals={[
            { id: 'm_raw', label: 'Raw Message m(t)' },
            { id: 'm_processed', label: 'Conditioned m_p(t)' },
          ]}
          selectedSignalId={activeSignal.metadata.id}
          onSelectSignal={onSelectSignal}
          titlePrefix="Input Signal Generator & Domain Analyzer"
          externalAudioOverride={externalAudioOverride}
        />
      </div>
    </div>
  );
};
