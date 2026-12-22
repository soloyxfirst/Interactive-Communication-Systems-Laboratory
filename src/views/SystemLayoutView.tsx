import React, { useCallback, useMemo, useState } from 'react';
import { ChannelLinkPanel } from '../components/ChannelLinkPanel';
import { DemodulatorSchematic } from '../components/DemodulatorSchematic';
import { MathTex } from '../components/MathTex';
import { ModulatorSchematic } from '../components/ModulatorSchematic';
import { ParameterPanel } from '../components/ParameterPanel';
import { SignalAnalyzerWorkspace } from '../components/SignalAnalyzerWorkspace';
import { SignalFlowPlayer } from '../components/SignalFlowPlayer';
import { SystemArchitectureDiagram } from '../components/SystemArchitectureDiagram';
import { SYSTEM_BLOCKS } from '../data/systemBlocks';
import type { SimulationParams, SimulationResult, SystemBlockId } from '../dsp/types';
import { getSignalFlowStages, type SignalFlowStage } from '../utils/signalFlowStages';
import type { UploadedAudioAsset } from '../utils/audioUpload';
import type { UploadedVideoAsset } from '../utils/videoUpload';

interface SystemLayoutViewProps {
  sim: SimulationResult;
  params: SimulationParams;
  selectedBlock: SystemBlockId;
  selectedConnectionId: string;
  selectedSignalId: string;
  highlightedBlock?: SystemBlockId | null;
  uploadedVideo?: UploadedVideoAsset | null;
  onAcceptAudio?: (asset: UploadedAudioAsset) => void;
  onAcceptVideo?: (asset: UploadedVideoAsset, waveformSamples: Float64Array) => void;
  onRemoveVideo?: () => void;
  onSelectBlock: (id: SystemBlockId) => void;
  onSelectConnection: (connId: string, signalId: string) => void;
  onSelectSignal: (signalId: string) => void;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
  onResetParams: () => void;
}

export const SystemLayoutView: React.FC<SystemLayoutViewProps> = ({
  sim,
  params,
  selectedBlock,
  selectedConnectionId,
  selectedSignalId,
  highlightedBlock,
  uploadedVideo = null,
  onAcceptAudio,
  onAcceptVideo,
  onRemoveVideo,
  onSelectBlock,
  onSelectConnection,
  onSelectSignal,
  onUpdateParams,
  onResetParams,
}) => {
  const [isPlayingFlow, setIsPlayingFlow] = useState(false);

  const systemStages = useMemo(
    () => getSignalFlowStages('system', params.modulationType),
    [params.modulationType]
  );

  const handleSelectStage = useCallback(
    (stage: SignalFlowStage) => {
      if (stage.blockId) {
        onSelectBlock(stage.blockId);
      }
      if (stage.connectionId) {
        onSelectConnection(stage.connectionId, stage.signalId);
      } else {
        onSelectSignal(stage.signalId);
      }
    },
    [onSelectBlock, onSelectConnection, onSelectSignal]
  );

  const handlePlayingStateChange = useCallback((playing: boolean) => {
    setIsPlayingFlow(playing);
  }, []);

  const blockSpec = SYSTEM_BLOCKS.find((b) => b.id === selectedBlock) ?? SYSTEM_BLOCKS[0];
  const activeSignal = sim.signals[selectedSignalId] ?? sim.signals[blockSpec.outputSignalId] ?? sim.signals.s_mod;
  const availableSignalList = Object.values(sim.signals).map((s) => ({
    id: s.metadata.id,
    label: s.metadata.label,
  }));

  return (
    <div className="flex flex-col gap-3 lg:flex-1 lg:h-full lg:min-h-0 lg:overflow-hidden">
      <div className="shrink-0">
        <SignalFlowPlayer
          title="End-to-End System Signal Flow"
          stages={systemStages}
          activeSignalId={selectedSignalId}
          onSelectStage={handleSelectStage}
          onPlayingStateChange={handlePlayingStateChange}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch flex-1 min-h-0 lg:overflow-hidden">
        {/* Left: Independent Scrollable Block-Focused Parameters */}
        <div
          data-testid="left-scroll-panel"
          className="lg:col-span-3 lg:h-full lg:min-h-0 flex flex-col lg:overflow-hidden"
        >
          <ParameterPanel
            params={params}
            focusSection="block"
            selectedBlock={selectedBlock}
            uploadedVideo={uploadedVideo}
            onAcceptAudio={onAcceptAudio}
            onAcceptVideo={onAcceptVideo}
            onRemoveVideo={onRemoveVideo}
            onChange={onUpdateParams}
            onReset={onResetParams}
          />
        </div>

        {/* Right: Independent Scrollable Architecture + Block Engineering Details + Signal Inspector */}
        <div
          data-testid="right-scroll-panel"
          className="lg:col-span-9 lg:h-full lg:overflow-y-auto lg:min-h-0 overscroll-contain flex flex-col gap-4 pr-0.5"
        >
          <SystemArchitectureDiagram
            selectedBlock={selectedBlock}
            selectedConnectionId={selectedConnectionId}
            connections={sim.connections}
            params={params}
            highlightedBlock={highlightedBlock}
            isPlayingFlow={isPlayingFlow}
            onSelectBlock={onSelectBlock}
            onSelectConnection={onSelectConnection}
          />

          <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div>
                <div className="text-xs font-mono text-[#1d5bbf] font-semibold">
                  Block {blockSpec.order} of {SYSTEM_BLOCKS.length}
                </div>
                <h2 className="text-lg font-bold text-[#13253b]">{blockSpec.title}</h2>
              </div>

              <div className="flex items-center gap-2">
                {blockSpec.inputSignalId && (
                  <button
                    type="button"
                    onClick={() => onSelectSignal(blockSpec.inputSignalId!)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-mono text-slate-700 hover:bg-slate-50"
                  >
                    Inspect Input
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSelectSignal(blockSpec.outputSignalId)}
                  className="px-2.5 py-1 rounded-lg border border-[#1d5bbf] bg-[#eef5ff] text-xs font-mono text-[#163458] font-semibold hover:bg-blue-100"
                >
                  Inspect Output
                </button>
              </div>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">{blockSpec.roleSummary}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-blue-200 bg-[#f5f9ff]">
                <div className="font-semibold text-[#163458] mb-1">Mathematical Model</div>
                <MathTex
                  math={blockSpec.mathematicalModel}
                  autoConvert
                  className="text-[#1d5bbf] text-xs"
                />
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                <div className="font-semibold text-[#13253b] mb-1">Input → Output Transformation</div>
                <div className="text-slate-700">
                  <span className="font-medium">In:</span> {blockSpec.inputDescription}
                </div>
                <div className="text-slate-700 mt-0.5">
                  <span className="font-medium">Out:</span> {blockSpec.outputDescription}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-medium text-slate-800">Internal Sub-Stages:</span>
              {blockSpec.internalStages.map((st, idx) => (
                <React.Fragment key={st}>
                  <span>{st}</span>
                  {idx < blockSpec.internalStages.length - 1 && <span aria-hidden="true">·</span>}
                </React.Fragment>
              ))}
            </div>

            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded p-2.5">
              {blockSpec.engineeringNotes}
            </p>
          </div>

          {(selectedBlock === 'modulator' || selectedBlock === 'transmitter') && (
            <ModulatorSchematic
              modulationType={params.modulationType}
              architecture={params.modulatorArch}
              selectedSignalId={selectedSignalId}
              isPlayingFlow={isPlayingFlow}
              onSelectSignal={onSelectSignal}
            />
          )}

          {(selectedBlock === 'channel' || selectedBlock === 'noise-generator') && (
            <ChannelLinkPanel
              params={params}
              sim={sim}
              selectedSignalId={selectedSignalId}
              isPlayingFlow={isPlayingFlow}
              onSelectSignal={onSelectSignal}
              onUpdateParams={onUpdateParams}
            />
          )}

          {(selectedBlock === 'demodulator' || selectedBlock === 'receiver') && (
            <DemodulatorSchematic
              architecture={params.demodulatorArch}
              superhetEnabled={params.superhetEnabled}
              selectedSignalId={selectedSignalId}
              isPlayingFlow={isPlayingFlow}
              onSelectSignal={onSelectSignal}
            />
          )}

          <SignalAnalyzerWorkspace
            signal={activeSignal}
            availableSignals={availableSignalList}
            selectedSignalId={activeSignal.metadata.id}
            onSelectSignal={onSelectSignal}
            titlePrefix={`Block ${blockSpec.order} Signal Probe`}
          />
        </div>
      </div>
    </div>
  );
};

