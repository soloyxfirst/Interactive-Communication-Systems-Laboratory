import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AauHeaderBar } from './components/AauHeaderBar';
import { ParameterHighlightProvider } from './components/NumericSliderControl';
import { TimeDomainScaleProvider } from './components/TimeDomainScaleContext';
import type { NotebookLmAudioMeta } from './dsp/exportUtils';
import { runConversionPipeline } from './dsp/pipeline';
import { DEFAULT_PARAMS, runSystemSimulation } from './dsp/simulator';
import type { SimulationParams, SystemBlockId } from './dsp/types';
import type { UploadedAudioAsset } from './utils/audioUpload';
import type { UploadedVideoAsset } from './utils/videoUpload';
import type { VideoFrameSnapshot } from './components/VideoAnalysisPanel';
import type { ExperimentTemplate } from './data/experiments';
import { ChannelView } from './views/ChannelView';
import { CreditsView } from './views/CreditsView';
import { DemodulationLabView } from './views/DemodulationLabView';
import { HomeView, type NavTab } from './views/HomeView';
import { InputView } from './views/InputView';
import { ModulationLabView } from './views/ModulationLabView';
import { ReceiverView } from './views/ReceiverView';
import { SignalFlowLabView } from './views/SignalFlowLabView';
import { StudyModeView } from './views/StudyModeView';
import { SystemLayoutView } from './views/SystemLayoutView';
import { TransmitterView } from './views/TransmitterView';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [operatingMode, setOperatingMode] = useState<'interactive' | 'study'>('interactive');

  const [params, setParams] = useState<SimulationParams>(DEFAULT_PARAMS);
  const [selectedBlock, setSelectedBlock] = useState<SystemBlockId>('modulator');
  const [selectedConnectionId, setSelectedConnectionId] = useState<string>('conn-mod-tx');
  const [selectedSignalId, setSelectedSignalId] = useState<string>('s_mod');
  const [highlightedBlock, setHighlightedBlock] = useState<SystemBlockId | null>(null);
  const [uploadedAudio, setUploadedAudio] = useState<UploadedAudioAsset | null>(null);
  const [uploadedVideo, setUploadedVideo] = useState<UploadedVideoAsset | null>(null);
  const [videoAudioBuffer, setVideoAudioBuffer] = useState<AudioBuffer | null>(null);
  const [videoFrameSnapshot, setVideoFrameSnapshot] = useState<VideoFrameSnapshot | null>(null);
  const [audioMeta, setAudioMeta] = useState<NotebookLmAudioMeta | undefined>(undefined);
  const [activeExperiment, setActiveExperiment] = useState<ExperimentTemplate | null>(null);
  const uploadedVideoUrlRef = useRef<string | null>(null);
  const uploadedAudioUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.get('autostart') === '1') {
      setActiveTab('input');
    }
  }, []);

  useEffect(() => {
    return () => {
      if (uploadedVideoUrlRef.current) {
        URL.revokeObjectURL(uploadedVideoUrlRef.current);
      }
      if (uploadedAudioUrlRef.current) {
        URL.revokeObjectURL(uploadedAudioUrlRef.current);
      }
    };
  }, []);

  const baseSim = useMemo(() => runSystemSimulation(params), [params]);

  const conversionPipeline = useMemo(
    () =>
      runConversionPipeline(baseSim.signals.m_raw, {
        samplingEnabled: params.samplingEnabled ?? true,
        samplingMode: params.samplingMode ?? 'sample-hold',
        samplingFreqHz:
          params.samplingFreqHz ??
          (params.waveform === 'audio-voice' ? params.audioSampleRateHz ?? 48000 : 256),
        quantizationEnabled: params.quantizationEnabled ?? true,
        quantizerBits: params.quantizerBits ?? 4,
        quantizerMode: params.quantizerMode ?? 'uniform',
        pcmEncodingEnabled: params.pcmEncodingEnabled ?? true,
        channelSnrDb: params.snrDb,
        noiseEnabled: params.noiseEnabled,
        modulationType: params.modulationType,
        noiseSeed: params.noiseSeed,
        idealChannelEnabled: params.idealChannelEnabled,
      }),
    [
      baseSim.signals.m_raw,
      params.samplingEnabled,
      params.samplingMode,
      params.samplingFreqHz,
      params.waveform,
      params.audioSampleRateHz,
      params.quantizationEnabled,
      params.quantizerBits,
      params.quantizerMode,
      params.pcmEncodingEnabled,
      params.snrDb,
      params.noiseEnabled,
      params.modulationType,
      params.noiseSeed,
      params.idealChannelEnabled,
    ]
  );

  // Feed true PCM bits directly into the digital transmitter when Input is in Digital Communication mode
  const sim = useMemo(() => {
    const isDigitalPcm =
      params.inputMode === 'digital' &&
      (params.pcmEncodingEnabled ?? true) &&
      conversionPipeline.pcmResult &&
      conversionPipeline.pcmResult.bits.length > 0;
    if (!isDigitalPcm) return baseSim;
    return runSystemSimulation({
      ...params,
      customDigitalBits: conversionPipeline.pcmResult!.bits,
    });
  }, [baseSim, params, conversionPipeline.pcmResult]);

  const handleUpdateParams = useCallback((patch: Partial<SimulationParams>) => {
    setParams((prev) => {
      const next = { ...prev, ...patch };
      if (patch.modulationType) {
        const isDigMod = ['ASK', 'FSK', 'BPSK', 'DPSK', 'QPSK', 'PSK', 'QAM'].includes(
          patch.modulationType
        );
        if (!patch.txCategory) {
          next.txCategory = isDigMod ? 'digital' : 'analog';
        }
      }
      if (next.matchTxModulation && patch.modulationType) {
        switch (patch.modulationType) {
          case 'AM':
          case 'DSB-LC':
            next.demodulatorArch = 'am-envelope';
            break;
          case 'DSB-SC':
            next.demodulatorArch = 'dsb-costas';
            break;
          case 'SSB':
            next.demodulatorArch = 'ssb-coherent';
            break;
          case 'VSB':
            next.demodulatorArch = 'vsb-coherent';
            break;
          case 'FM':
            next.demodulatorArch = 'fm-pll';
            break;
          case 'PM':
            next.demodulatorArch = 'pm-phase-detector';
            break;
          case 'ASK':
            next.demodulatorArch = 'digital-ask-demod';
            break;
          case 'FSK':
            next.demodulatorArch = 'digital-fsk-demod';
            break;
          case 'BPSK':
          case 'PSK':
            next.demodulatorArch = 'digital-bpsk-demod';
            break;
          case 'DPSK':
            next.demodulatorArch = 'digital-dpsk-demod';
            break;
          case 'QPSK':
            next.demodulatorArch = 'digital-qpsk-demod';
            break;
          case 'QAM':
            next.demodulatorArch = 'digital-qam-demod';
            break;
          default:
            next.demodulatorArch = 'digital-coherent';
            break;
        }
      }
      return next;
    });
  }, []);

  const handleAcceptAudio = useCallback((asset: UploadedAudioAsset) => {
    if (uploadedAudioUrlRef.current && uploadedAudioUrlRef.current !== asset.objectUrl) {
      URL.revokeObjectURL(uploadedAudioUrlRef.current);
    }
    uploadedAudioUrlRef.current = asset.objectUrl;
    setUploadedAudio(asset);
    setAudioMeta({
      fileName: asset.fileName,
      format: asset.mimeType,
      durationSec: asset.durationSec,
      sampleRateHz: asset.sampleRate,
      channels: asset.channels,
      experimentName: 'Unified Audio Transmission Lab',
      relatedNotes: 'Original uploaded audio asset routed through Input, TX, Channel, and RX.',
      classification: 'original-uploaded-audio',
    });
    setParams((prev) => ({
      ...prev,
      waveform: 'audio-voice',
      customAudioSamples: asset.previewSamples,
      customAudioLabel: asset.fileName,
      audioSampleRateHz: asset.sampleRate,
      samplingFreqHz: asset.sampleRate,
    }));
  }, []);

  const handleAcceptVideo = useCallback(
    (asset: UploadedVideoAsset, waveformSamples: Float64Array) => {
      if (uploadedVideoUrlRef.current && uploadedVideoUrlRef.current !== asset.objectUrl) {
        URL.revokeObjectURL(uploadedVideoUrlRef.current);
      }
      uploadedVideoUrlRef.current = asset.objectUrl;
      setUploadedVideo(asset);
      setVideoAudioBuffer(null);
      setVideoFrameSnapshot(null);
      setParams((prev) => ({
        ...prev,
        waveform: 'video-scan',
        customVideoSamples: waveformSamples,
        customVideoLabel: asset.name,
      }));
    },
    []
  );

  const handleRemoveVideo = useCallback(() => {
    if (uploadedVideoUrlRef.current) {
      URL.revokeObjectURL(uploadedVideoUrlRef.current);
      uploadedVideoUrlRef.current = null;
    }
    setUploadedVideo(null);
    setVideoAudioBuffer(null);
    setVideoFrameSnapshot(null);
    setParams((prev) => ({
      ...prev,
      customVideoSamples: undefined,
      customVideoLabel: undefined,
    }));
  }, []);

  const handleResetParams = useCallback(() => {
    if (uploadedVideoUrlRef.current) {
      URL.revokeObjectURL(uploadedVideoUrlRef.current);
      uploadedVideoUrlRef.current = null;
    }
    if (uploadedAudioUrlRef.current) {
      URL.revokeObjectURL(uploadedAudioUrlRef.current);
      uploadedAudioUrlRef.current = null;
    }
    setUploadedAudio(null);
    setUploadedVideo(null);
    setVideoAudioBuffer(null);
    setVideoFrameSnapshot(null);
    setParams(DEFAULT_PARAMS);
  }, []);

  const handleSelectBlock = useCallback((blockId: SystemBlockId) => {
    setSelectedBlock(blockId);
    setHighlightedBlock(null);
    const blockToSignal: Record<SystemBlockId, { connId: string; sigId: string }> = {
      'info-source': { connId: 'conn-source-transducer', sigId: 'm_raw' },
      'input-transducer': { connId: 'conn-transducer-proc', sigId: 'm_raw' },
      'input-processing': { connId: 'conn-proc-mod', sigId: 'm_processed' },
      modulator: { connId: 'conn-mod-tx', sigId: 's_mod' },
      transmitter: { connId: 'conn-tx-channel', sigId: 's_tx' },
      channel: { connId: 'conn-channel-rx', sigId: 'r_received' },
      'noise-generator': { connId: 'conn-noise-channel', sigId: 'n_channel' },
      receiver: { connId: 'conn-rx-demod', sigId: 'rx_rf_amp' },
      demodulator: { connId: 'conn-demod-outproc', sigId: 'm_recovered' },
      'output-processing': { connId: 'conn-outproc-dest', sigId: 'y_dest' },
      destination: { connId: 'conn-outproc-dest', sigId: 'y_dest' },
    };
    const mapped = blockToSignal[blockId];
    if (mapped) {
      setSelectedConnectionId(mapped.connId);
      setSelectedSignalId(mapped.sigId);
    }
  }, []);

  const handleSelectConnection = useCallback((connId: string, signalId: string) => {
    setSelectedConnectionId(connId);
    setSelectedSignalId(signalId);
  }, []);

  const handleNavigate = useCallback(
    (tab: NavTab) => {
      setActiveTab(tab);
      if (tab === 'study') {
        setOperatingMode('study');
      } else {
        setOperatingMode('interactive');
      }

      if (tab === 'input') {
        setSelectedSignalId('m_raw');
      } else if (tab === 'transmitter') {
        setSelectedSignalId('s_tx');
      } else if (tab === 'modulation') {
        setSelectedSignalId('s_mod');
      } else if (tab === 'channel') {
        setSelectedSignalId('r_received');
      } else if (tab === 'receiver' || tab === 'demodulation') {
        if (
          !selectedSignalId.startsWith('demod_') &&
          !selectedSignalId.startsWith('costas_') &&
          !selectedSignalId.startsWith('pll_') &&
          selectedSignalId !== 'm_recovered' &&
          selectedSignalId !== 'r_received' &&
          selectedSignalId !== 'rx_rf_amp'
        ) {
          setSelectedSignalId('m_recovered');
        }
      }
    },
    [selectedSignalId]
  );

  const handleHighlightFromStudy = useCallback(
    (
      blockId: SystemBlockId,
      connId: string,
      tab: NavTab,
      preset?: Partial<SimulationParams>
    ) => {
      if (preset) handleUpdateParams(preset);
      handleSelectBlock(blockId);
      setHighlightedBlock(blockId);
      const conn = sim.connections.find((c) => c.id === connId);
      if (conn) {
        setSelectedConnectionId(conn.id);
        setSelectedSignalId(conn.signal.metadata.id);
      }
      setOperatingMode('interactive');
      setActiveTab(tab);
    },
    [handleSelectBlock, handleUpdateParams, sim.connections]
  );

  const isLockedSplitTab =
    activeTab === 'input' ||
    activeTab === 'system-layout' ||
    activeTab === 'transmitter' ||
    activeTab === 'channel' ||
    activeTab === 'receiver' ||
    activeTab === 'modulation' ||
    activeTab === 'demodulation';

  return (
    <TimeDomainScaleProvider>
      <ParameterHighlightProvider>
        <div
          className={`min-h-screen flex flex-col bg-[#eef3f8] text-[#13253b] ${
            isLockedSplitTab ? 'lg:h-screen lg:overflow-hidden' : ''
          }`}
        >
        <AauHeaderBar
          activeTab={activeTab}
          operatingMode={operatingMode}
          onNavigate={handleNavigate}
          onSetMode={setOperatingMode}
        />

        <main
          className={`flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-4 flex flex-col gap-4 ${
            isLockedSplitTab ? 'lg:min-h-0 lg:overflow-hidden' : ''
          }`}
        >
          {activeTab === 'home' && (
            <HomeView
              sim={sim}
              params={params}
              onNavigate={handleNavigate}
              onSelectBlockAndOpen={(blockId, tab) => {
                handleSelectBlock(blockId);
                handleNavigate(tab);
              }}
            />
          )}

          {activeTab === 'credits' && (
            <CreditsView onReturnHome={() => handleNavigate('home')} />
          )}

          {activeTab === 'input' && (
            <InputView
              sim={sim}
              params={params}
              pipeline={conversionPipeline}
              selectedSignalId={selectedSignalId}
              uploadedAudio={uploadedAudio}
              uploadedVideo={uploadedVideo}
              onAcceptAudio={handleAcceptAudio}
              onAcceptVideo={handleAcceptVideo}
              onRemoveVideo={handleRemoveVideo}
              onVideoAudioDecoded={setVideoAudioBuffer}
              onFrameSnapshot={setVideoFrameSnapshot}
              onAudioMetaLoaded={setAudioMeta}
              onSelectSignal={setSelectedSignalId}
              onUpdateParams={handleUpdateParams}
              onResetParams={handleResetParams}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'system-layout' && (
            <SystemLayoutView
              sim={sim}
              params={params}
              selectedBlock={selectedBlock}
              selectedConnectionId={selectedConnectionId}
              selectedSignalId={selectedSignalId}
              highlightedBlock={highlightedBlock}
              uploadedVideo={uploadedVideo}
              onAcceptAudio={handleAcceptAudio}
              onAcceptVideo={handleAcceptVideo}
              onRemoveVideo={handleRemoveVideo}
              onSelectBlock={handleSelectBlock}
              onSelectConnection={handleSelectConnection}
              onSelectSignal={setSelectedSignalId}
              onUpdateParams={handleUpdateParams}
              onResetParams={handleResetParams}
            />
          )}

          {activeTab === 'transmitter' && (
            <TransmitterView
              sim={sim}
              params={params}
              pipeline={conversionPipeline}
              selectedSignalId={selectedSignalId}
              uploadedAudio={uploadedAudio}
              uploadedVideo={uploadedVideo}
              videoFrameSnapshot={videoFrameSnapshot}
              onSelectSignal={setSelectedSignalId}
              onUpdateParams={handleUpdateParams}
              onResetParams={handleResetParams}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'modulation' && (
            <ModulationLabView
              sim={sim}
              params={params}
              selectedSignalId={selectedSignalId}
              onSelectSignal={setSelectedSignalId}
              onUpdateParams={handleUpdateParams}
              onResetParams={handleResetParams}
            />
          )}

          {activeTab === 'channel' && (
            <ChannelView
              sim={sim}
              params={params}
              pipeline={conversionPipeline}
              selectedSignalId={selectedSignalId}
              uploadedAudio={uploadedAudio}
              uploadedVideo={uploadedVideo}
              onSelectSignal={setSelectedSignalId}
              onUpdateParams={handleUpdateParams}
              onResetParams={handleResetParams}
            />
          )}

          {activeTab === 'receiver' && (
            <ReceiverView
              sim={sim}
              params={params}
              pipeline={conversionPipeline}
              selectedSignalId={selectedSignalId}
              uploadedAudio={uploadedAudio}
              uploadedVideo={uploadedVideo}
              videoAudioBuffer={videoAudioBuffer}
              videoFrameSnapshot={videoFrameSnapshot}
              onSelectSignal={setSelectedSignalId}
              onUpdateParams={handleUpdateParams}
              onResetParams={handleResetParams}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'demodulation' && (
            <DemodulationLabView
              sim={sim}
              params={params}
              selectedSignalId={selectedSignalId}
              onSelectSignal={setSelectedSignalId}
              onUpdateParams={handleUpdateParams}
              onResetParams={handleResetParams}
            />
          )}

          {activeTab === 'study' && (
            <StudyModeView
              sim={sim}
              audioMeta={audioMeta}
              videoMeta={
                uploadedVideo
                  ? {
                      fileName: uploadedVideo.name,
                      format: uploadedVideo.mimeType,
                      durationSec: uploadedVideo.durationSec,
                      width: uploadedVideo.width,
                      height: uploadedVideo.height,
                      sizeBytes: uploadedVideo.sizeBytes,
                      classification: 'video-recording',
                    }
                  : undefined
              }
              onHighlightInSystem={handleHighlightFromStudy}
              onBuildExperimentInLab={(exp) => {
                setActiveExperiment(exp);
                setOperatingMode('interactive');
                setActiveTab('lab');
              }}
            />
          )}

          {activeTab === 'lab' && (
            <SignalFlowLabView
              activeExperiment={activeExperiment}
              onExitExperiment={() => setActiveExperiment(null)}
              externalVideoSnapshot={videoFrameSnapshot}
            />
          )}
        </main>
        </div>
      </ParameterHighlightProvider>
    </TimeDomainScaleProvider>
  );
}

