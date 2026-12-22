import React, { useEffect, useRef, useState } from 'react';
import { Volume2, Square, Film, Activity, Grid } from 'lucide-react';
import type { LabBlockKind, LabNode, LabSimulationResult } from '../../lab/types';
import type { VideoFrameSnapshot } from '../VideoAnalysisPanel';
import { BinarySequenceStrip, ConstellationPlot, EyeDiagramPlot } from '../charts/DigitalPlots';
import { FrequencyDomainPlot } from '../charts/FrequencyDomainPlot';
import { TimeDomainPlot } from '../charts/TimeDomainPlot';

const DEDICATED_OUTPUT_KINDS = new Set<LabBlockKind>([
  'time-output',
  'freq-output',
  'audio-output',
  'binary-output',
  'sampled-output',
  'quantized-output',
  'reconstructed-output',
  'constellation-output',
  'eye-output',
  'video-output',
  'fft2d-output',
]);

interface LabDedicatedOutputsPanelProps {
  nodes: LabNode[];
  simulation: LabSimulationResult;
  externalVideoSnapshot?: VideoFrameSnapshot | null;
}

const VideoSnapshotCanvas: React.FC<{ snapshot: VideoFrameSnapshot; mode: 'frame' | 'fft' }> = ({
  snapshot,
  mode,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (mode === 'frame') {
      const w = Math.max(1, snapshot.procWidth);
      const h = Math.max(1, snapshot.procHeight);
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const img = ctx.createImageData(w, h);
      const len = Math.min(w * h, snapshot.lumaPixels.length);
      for (let i = 0; i < len; i++) {
        const v = Math.max(0, Math.min(255, Math.round(snapshot.lumaPixels[i] * 255)));
        const idx = i * 4;
        img.data[idx] = v;
        img.data[idx + 1] = v;
        img.data[idx + 2] = v;
        img.data[idx + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    } else if (snapshot.fftMagnitudeNorm && snapshot.fftWidth && snapshot.fftHeight) {
      const w = Math.max(1, snapshot.fftWidth);
      const h = Math.max(1, snapshot.fftHeight);
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const img = ctx.createImageData(w, h);
      const len = Math.min(w * h, snapshot.fftMagnitudeNorm.length);
      for (let i = 0; i < len; i++) {
        const norm = Math.max(0, Math.min(1, snapshot.fftMagnitudeNorm[i]));
        const idx = i * 4;
        img.data[idx] = Math.round(norm * 255);
        img.data[idx + 1] = Math.round(Math.pow(norm, 0.72) * 195);
        img.data[idx + 2] = Math.round((1 - norm * 0.5) * 245);
        img.data[idx + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    }
  }, [snapshot, mode]);

  return (
    <canvas
      ref={canvasRef}
      className="max-w-full max-h-48 w-auto h-auto object-contain rounded border border-slate-200 bg-slate-950 mx-auto"
    />
  );
};

export const LabDedicatedOutputsPanel: React.FC<LabDedicatedOutputsPanelProps> = ({
  nodes,
  simulation,
  externalVideoSnapshot,
}) => {
  const [playingNodeId, setPlayingNodeId] = useState<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);

  useEffect(() => {
    return () => {
      sourceRef.current?.stop();
      void audioCtxRef.current?.close();
    };
  }, []);

  const outputNodes = nodes.filter((n) => DEDICATED_OUTPUT_KINDS.has(n.kind));
  if (outputNodes.length === 0) return null;

  const stopAudio = () => {
    try {
      sourceRef.current?.stop();
    } catch {
      // Ignore already stopped source
    }
    sourceRef.current = null;
    setPlayingNodeId(null);
  };

  const playSignalAudio = (nodeId: string, samples: Float64Array, fs: number, volume: number, durationSec: number) => {
    stopAudio();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const outFs = ctx.sampleRate;
    const targetLen = Math.max(1024, Math.floor(outFs * Math.max(0.4, Math.min(3, durationSec))));
    const buffer = ctx.createBuffer(1, targetLen, outFs);
    const ch = buffer.getChannelData(0);

    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      if (a > peak) peak = a;
    }
    const scale = peak > 1e-6 ? Math.min(1, volume) / peak : 0;

    // Resample / loop connected real buffer into AudioBuffer
    const ratio = fs / outFs;
    for (let i = 0; i < targetLen; i++) {
      const idx = Math.floor(i * ratio) % samples.length;
      ch[i] = samples[idx] * scale;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.onended = () => {
      setPlayingNodeId((cur) => (cur === nodeId ? null : cur));
    };
    sourceRef.current = src;
    setPlayingNodeId(nodeId);
    src.start();
  };

  return (
    <section data-testid="lab-dedicated-outputs" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2 text-xs font-bold text-[#163458]">
          <Activity className="w-4 h-4 text-[#1d5bbf]" />
          <span>Dedicated Adaptive Output Blocks ({outputNodes.length})</span>
        </div>
        <span className="text-[11px] text-slate-500">Live data from connected wires</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {outputNodes.map((node) => {
          const res = simulation.nodeResults[node.id];
          const sig = res?.primarySignal;
          const stats = res?.primaryStats;

          return (
            <article
              key={node.id}
              data-testid={`dedicated-output-${node.kind}`}
              className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-[#163458] truncate">{node.label}</h3>
                  <div className="text-[10px] font-mono text-slate-500 uppercase tracking-wide">
                    {node.kind}
                  </div>
                </div>
                {stats && (
                  <div className="text-[10px] font-mono tabular-nums text-slate-600 text-right shrink-0">
                    {stats.peakV.toFixed(2)}V pk · {stats.rmsV.toFixed(2)}V rms ·{' '}
                    {stats.dominantFreqHz >= 1000
                      ? `${(stats.dominantFreqHz / 1000).toFixed(2)} kHz`
                      : `${stats.dominantFreqHz.toFixed(1)} Hz`}
                  </div>
                )}
              </div>

              {!sig ? (
                <div className="h-32 flex items-center justify-center text-xs text-slate-400 bg-slate-50/70 rounded-lg border border-dashed border-slate-200 px-4 text-center">
                  Connect an upstream signal block to this output node to display live data.
                </div>
              ) : node.kind === 'time-output' || node.kind === 'reconstructed-output' ? (
                <TimeDomainPlot signal={sig} heightClass="h-44" />
              ) : node.kind === 'freq-output' ? (
                <FrequencyDomainPlot signal={sig} heightClass="h-44" />
              ) : node.kind === 'audio-output' ? (
                <div className="flex flex-col gap-2">
                  <TimeDomainPlot signal={sig} heightClass="h-28" compact hideScaleToolbar />
                  <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    <span className="text-[11px] text-slate-600 font-mono">
                      f_s = {(sig.fs / 1000).toFixed(0)} kHz · {sig.samples.length} samples
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (playingNodeId === node.id) {
                          stopAudio();
                        } else {
                          playSignalAudio(
                            node.id,
                            sig.samples,
                            sig.fs,
                            Number(node.params.volume ?? 0.4),
                            Number(node.params.durationSec ?? 1.5)
                          );
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                        playingNodeId === node.id
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : 'bg-[#163458] text-white hover:bg-[#1d4678]'
                      }`}
                    >
                      {playingNodeId === node.id ? (
                        <>
                          <Square className="w-3.5 h-3.5" /> Stop
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5" /> Play Signal
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : node.kind === 'binary-output' ? (
                sig.binaryBits && sig.binaryBits.length > 0 ? (
                  <BinarySequenceStrip
                    txBits={sig.binaryBits}
                    rxBits={sig.recoveredBits}
                    title={sig.recoveredBits ? 'Recovered vs TX Bits' : 'Connected Bit Sequence'}
                    ber={sig.ber}
                    ser={sig.ser}
                  />
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      Connected signal has no discrete bit metadata. Showing raw waveform below — wire a Binary Source, PCM Encoder, or Digital Demodulator.
                    </div>
                    <TimeDomainPlot signal={sig} heightClass="h-32" compact hideScaleToolbar />
                  </div>
                )
              ) : node.kind === 'sampled-output' ? (
                <div className="flex flex-col gap-2">
                  {sig.samplingInfo && (
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                      <span>f_s = {sig.samplingInfo.sampleRateHz} Hz</span>
                      <span>T_s = {(sig.samplingInfo.samplePeriodSec * 1000).toFixed(3)} ms</span>
                      <span>2f_max ≈ {Math.round(sig.samplingInfo.nyquistHz)} Hz</span>
                      <span className={sig.samplingInfo.isAliased ? 'text-rose-700 font-bold' : 'text-emerald-700 font-bold'}>
                        {sig.samplingInfo.isAliased ? 'Aliasing Risk' : 'Nyquist Satisfied'}
                      </span>
                    </div>
                  )}
                  <TimeDomainPlot signal={sig} heightClass="h-40" />
                </div>
              ) : node.kind === 'quantized-output' ? (
                <div className="flex flex-col gap-2">
                  {sig.quantizationInfo && (
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono bg-indigo-50/70 border border-indigo-200 rounded-lg px-3 py-1.5">
                      <span>n = {sig.quantizationInfo.bits} bits</span>
                      <span>L = {sig.quantizationInfo.levels} levels</span>
                      <span>Δ = {sig.quantizationInfo.stepSize.toFixed(3)} V</span>
                      <span className="font-bold text-[#1d5bbf]">
                        SQNR = {sig.quantizationInfo.sqnrDb.toFixed(1)} dB
                      </span>
                    </div>
                  )}
                  <TimeDomainPlot signal={sig} heightClass="h-40" />
                </div>
              ) : node.kind === 'constellation-output' ? (
                sig.iqConstellation && sig.iqConstellation.length > 0 ? (
                  <ConstellationPlot points={sig.iqConstellation} heightClass="h-44" />
                ) : (
                  <div className="h-32 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200 px-4 text-center">
                    Connect a digital modulator or demodulator (ASK, FSK, BPSK, DPSK, QPSK, QAM) to inspect I/Q constellation points.
                  </div>
                )
              ) : node.kind === 'eye-output' ? (
                sig.eyeTraces && sig.eyeTraces.length > 0 ? (
                  <EyeDiagramPlot traces={sig.eyeTraces} heightClass="h-44" />
                ) : (
                  <div className="h-32 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200 px-4 text-center">
                    Connect a line encoder or digital modulator/demodulator to view the 2-symbol eye diagram.
                  </div>
                )
              ) : node.kind === 'video-output' ? (
                externalVideoSnapshot ? (
                  <div className="flex flex-col gap-1.5 items-center">
                    <VideoSnapshotCanvas snapshot={externalVideoSnapshot} mode="frame" />
                    <div className="text-[10px] font-mono text-slate-600">
                      {externalVideoSnapshot.width}×{externalVideoSnapshot.height} →{' '}
                      {externalVideoSnapshot.procWidth}×{externalVideoSnapshot.procHeight} px
                    </div>
                  </div>
                ) : (
                  <div className="h-32 flex flex-col items-center justify-center gap-1.5 text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200 px-4 text-center">
                    <Film className="w-5 h-5 text-slate-400" />
                    <span>Upload a video in the Input tab to stream live aspect-ratio-preserving frames here.</span>
                  </div>
                )
              ) : (
                externalVideoSnapshot?.fftMagnitudeNorm ? (
                  <div className="flex flex-col gap-1.5 items-center">
                    <VideoSnapshotCanvas snapshot={externalVideoSnapshot} mode="fft" />
                    <div className="text-[10px] font-mono text-slate-600">
                      2D FFT Grid: {externalVideoSnapshot.fftWidth}×{externalVideoSnapshot.fftHeight} · DC {(externalVideoSnapshot.dcEnergyRatio * 100).toFixed(1)}%
                    </div>
                  </div>
                ) : (
                  <div className="h-32 flex flex-col items-center justify-center gap-1.5 text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200 px-4 text-center">
                    <Grid className="w-5 h-5 text-slate-400" />
                    <span>Upload a video in the Input tab to render its rectangular 2D Spatial FFT spectrum here.</span>
                  </div>
                )
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
