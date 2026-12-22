import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Download, FileSpreadsheet, Film } from 'lucide-react';
import { exportCanvasAsPng, exportTableAsCsv } from '../dsp/exportUtils';
import {
  computeAdaptiveSpatialFft2D,
  computeAdaptiveVideoResolution,
  type SpatialFftResult,
  type VideoQualityMode,
} from '../utils/spatialFft';
import type { UploadedVideoAsset } from '../utils/videoUpload';

export interface VideoFrameSnapshot {
  size: number;
  procWidth: number;
  procHeight: number;
  lumaPixels: Float64Array;
  timeSec: number;
  width: number;
  height: number;
  fftWidth?: number;
  fftHeight?: number;
  fftMagnitudeNorm?: Float32Array;
  qualityMode?: VideoQualityMode;
  fpsEstimate: number;
  dcEnergyRatio: number;
  highFreqEnergyRatio: number;
}

interface VideoAnalysisPanelProps {
  uploadedVideo: UploadedVideoAsset;
  onVideoAudioDecoded?: (
    buffer: AudioBuffer | null,
    status: 'loading' | 'ready' | 'none',
    message?: string
  ) => void;
  onFrameSnapshot?: (snapshot: VideoFrameSnapshot) => void;
  externalAudioTimeSec?: number | null;
  muteVideoElement?: boolean;
}

export const VideoAnalysisPanel: React.FC<VideoAnalysisPanelProps> = ({
  uploadedVideo,
  onVideoAudioDecoded,
  onFrameSnapshot,
  externalAudioTimeSec = null,
  muteVideoElement = true,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioWaveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastProcessedTimeRef = useRef<number>(-1);
  const rafRef = useRef<number | null>(null);

  const [spatialResult, setSpatialResult] = useState<SpatialFftResult | null>(null);
  const [capturedTimeSec, setCapturedTimeSec] = useState<number>(0);
  const [scaleMode, setScaleMode] = useState<'log' | 'linear'>('log');
  const [qualityMode, setQualityMode] = useState<VideoQualityMode>('high');
  const [fpsEstimate, setFpsEstimate] = useState<number>(30);
  const [isVideoReady, setIsVideoReady] = useState<boolean>(false);
  const [frameCountProcessed, setFrameCountProcessed] = useState<number>(0);
  const [resolution, setResolution] = useState<{ width: number; height: number }>({
    width: uploadedVideo.width ?? 0,
    height: uploadedVideo.height ?? 0,
  });
  const [procDims, setProcDims] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [videoTimeSec, setVideoTimeSec] = useState<number>(0);
  const [audioInfo, setAudioInfo] = useState<{
    sampleRate: number;
    channels: number;
    durationSec: number;
    buffer: AudioBuffer;
  } | null>(null);
  const [audioNote, setAudioNote] = useState<string>('Checking embedded audio track...');

  useEffect(() => {
    let cancelled = false;
    setAudioInfo(null);
    if (!uploadedVideo.rawFile) {
      const msg = 'Upload video file directly to inspect embedded audio stream.';
      setAudioNote(msg);
      onVideoAudioDecoded?.(null, 'none', msg);
      return;
    }
    setAudioNote('Decoding embedded audio track...');
    onVideoAudioDecoded?.(null, 'loading', 'Decoding embedded audio track...');
    (async () => {
      try {
        const arr = await uploadedVideo.rawFile!.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        await ctx.close();
        if (!cancelled) {
          setAudioInfo({
            sampleRate: decoded.sampleRate,
            channels: decoded.numberOfChannels,
            durationSec: decoded.duration,
            buffer: decoded,
          });
          setAudioNote('');
          onVideoAudioDecoded?.(decoded, 'ready');
        }
      } catch {
        if (!cancelled) {
          const msg = 'No decodable embedded audio track found in this video container.';
          setAudioNote(msg);
          onVideoAudioDecoded?.(null, 'none', msg);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uploadedVideo.rawFile, onVideoAudioDecoded]);

  const drawFftCanvas = useCallback(
    (res: SpatialFftResult, mode: 'log' | 'linear') => {
      const fftCanvas = fftCanvasRef.current;
      if (!fftCanvas) return;
      const W = res.width;
      const H = res.height;
      const displayW = 300;
      const aspect = Math.max(0.45, Math.min(2.2, H / Math.max(1, W)));
      const padL = 38;
      const padR = 10;
      const padT = 18;
      const padB = 30;
      const plotW = displayW - padL - padR;
      const plotH = Math.max(120, Math.min(300, Math.round(plotW * aspect)));
      const displayH = plotH + padT + padB;

      fftCanvas.width = displayW;
      fftCanvas.height = displayH;
      const sCtx = fftCanvas.getContext('2d');
      if (!sCtx) return;

      sCtx.fillStyle = '#0f172a';
      sCtx.fillRect(0, 0, displayW, displayH);

      let maxLinear = 1e-6;
      if (mode === 'linear') {
        for (let i = 0; i < W * H; i++) {
          if (res.rawMagnitude[i] > maxLinear) maxLinear = res.rawMagnitude[i];
        }
      }

      const img = sCtx.createImageData(plotW, plotH);
      for (let y = 0; y < plotH; y++) {
        const sy = Math.min(H - 1, Math.floor((y / plotH) * H));
        for (let x = 0; x < plotW; x++) {
          const sx = Math.min(W - 1, Math.floor((x / plotW) * W));
          const norm =
            mode === 'log'
              ? res.magnitudeNorm[sy * W + sx]
              : Math.min(1, res.rawMagnitude[sy * W + sx] / maxLinear);
          const r = Math.round(255 * Math.min(1, Math.pow(norm, 1.25) * 1.45));
          const g = Math.round(255 * Math.max(0, Math.min(1, norm * 1.3 - 0.1)));
          const b = Math.round(255 * Math.max(0.18, Math.min(1, 0.4 + norm * 0.6)));
          const idx = (y * plotW + x) * 4;
          img.data[idx] = r;
          img.data[idx + 1] = g;
          img.data[idx + 2] = b;
          img.data[idx + 3] = 255;
        }
      }
      sCtx.putImageData(img, padL, padT);

      const cx = padL + plotW / 2;
      const cy = padT + plotH / 2;
      sCtx.strokeStyle = 'rgba(255,255,255,0.45)';
      sCtx.lineWidth = 1;
      sCtx.beginPath();
      sCtx.moveTo(cx, padT);
      sCtx.lineTo(cx, padT + plotH);
      sCtx.moveTo(padL, cy);
      sCtx.lineTo(padL + plotW, cy);
      sCtx.stroke();

      sCtx.strokeStyle = '#94a3b8';
      sCtx.strokeRect(padL, padT, plotW, plotH);

      const halfU = Math.round(W / 2);
      const halfV = Math.round(H / 2);
      sCtx.fillStyle = '#e2e8f0';
      sCtx.font = '9px "IBM Plex Mono", monospace';
      sCtx.textBaseline = 'top';
      sCtx.textAlign = 'left';
      sCtx.fillText(`-${halfU}`, padL, padT + plotH + 3);
      sCtx.textAlign = 'center';
      sCtx.fillText('0', cx, padT + plotH + 3);
      sCtx.textAlign = 'right';
      sCtx.fillText(`+${halfU}`, padL + plotW, padT + plotH + 3);

      sCtx.textAlign = 'center';
      sCtx.fillStyle = '#93c5fd';
      sCtx.fillText(`u cycles/width (${W}×${H} FFT)`, padL + plotW / 2, padT + plotH + 16);

      sCtx.textBaseline = 'middle';
      sCtx.textAlign = 'right';
      sCtx.fillStyle = '#e2e8f0';
      sCtx.fillText(`+${halfV}`, padL - 4, padT + 4);
      sCtx.fillText('0', padL - 4, cy);
      sCtx.fillText(`-${halfV}`, padL - 4, padT + plotH - 4);

      sCtx.textBaseline = 'top';
      sCtx.textAlign = 'left';
      sCtx.fillStyle = '#f8fafc';
      sCtx.font = 'bold 9.5px "IBM Plex Mono", monospace';
      sCtx.fillText(`2D FFT (${mode === 'log' ? 'Log' : 'Lin'} |F(u,v)|)`, padL, 4);
    },
    []
  );

  const captureAndAnalyzeFrame = useCallback(
    (force = false) => {
      const vid = videoRef.current;
      const frameCanvas = frameCanvasRef.current;
      if (!vid || !frameCanvas || vid.readyState < 2) return;

      const t = vid.currentTime;
      if (!force && Math.abs(t - lastProcessedTimeRef.current) < 0.015) return;
      lastProcessedTimeRef.current = t;

      const origW = vid.videoWidth || resolution.width || 64;
      const origH = vid.videoHeight || resolution.height || 64;
      const dims = computeAdaptiveVideoResolution(origW, origH, qualityMode);

      frameCanvas.width = dims.procWidth;
      frameCanvas.height = dims.procHeight;
      const fCtx = frameCanvas.getContext('2d', { willReadFrequently: true });
      if (!fCtx) return;

      try {
        fCtx.drawImage(vid, 0, 0, dims.procWidth, dims.procHeight);
        const imgData = fCtx.getImageData(0, 0, dims.procWidth, dims.procHeight).data;
        const count = dims.procWidth * dims.procHeight;
        const gray = new Float64Array(count);
        for (let i = 0; i < count; i++) {
          const p = i * 4;
          gray[i] = (0.299 * imgData[p] + 0.587 * imgData[p + 1] + 0.114 * imgData[p + 2]) / 255;
        }

        const res = computeAdaptiveSpatialFft2D(
          gray,
          dims.procWidth,
          dims.procHeight,
          qualityMode,
          origW,
          origH
        );
        setProcDims({ width: dims.procWidth, height: dims.procHeight });
        setSpatialResult(res);
        setCapturedTimeSec(t);
        setFrameCountProcessed((c) => c + 1);
        drawFftCanvas(res, scaleMode);

        onFrameSnapshot?.({
          size: Math.max(dims.procWidth, dims.procHeight),
          procWidth: dims.procWidth,
          procHeight: dims.procHeight,
          lumaPixels: gray,
          timeSec: t,
          width: origW,
          height: origH,
          fftWidth: res.width,
          fftHeight: res.height,
          fftMagnitudeNorm: res.magnitudeNorm,
          qualityMode,
          fpsEstimate,
          dcEnergyRatio: res.dcEnergyRatio,
          highFreqEnergyRatio: res.highFreqEnergyRatio,
        });
      } catch {
        // Cross-origin or empty frame safely ignored
      }
    },
    [drawFftCanvas, scaleMode, qualityMode, onFrameSnapshot, resolution.width, resolution.height, fpsEstimate]
  );

  // Re-analyze when qualityMode changes
  useEffect(() => {
    if (isVideoReady) {
      captureAndAnalyzeFrame(true);
    }
  }, [qualityMode, isVideoReady, captureAndAnalyzeFrame]);

  useEffect(() => {
    if (spatialResult) {
      drawFftCanvas(spatialResult, scaleMode);
    }
  }, [scaleMode, spatialResult, drawFftCanvas]);

  const stopLiveLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startLiveLoop = useCallback(() => {
    stopLiveLoop();
    const tick = () => {
      const vid = videoRef.current;
      if (!vid || vid.paused || vid.ended) {
        rafRef.current = null;
        return;
      }
      setVideoTimeSec(vid.currentTime);
      captureAndAnalyzeFrame(false);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stopLiveLoop, captureAndAnalyzeFrame]);

  useEffect(() => {
    return () => stopLiveLoop();
  }, [stopLiveLoop]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || externalAudioTimeSec === null) return;
    if (Math.abs(vid.currentTime - externalAudioTimeSec) > 0.2) {
      try {
        vid.currentTime = Math.max(
          0,
          Math.min(uploadedVideo.durationSec || externalAudioTimeSec, externalAudioTimeSec)
        );
      } catch {
        // Ignore seek before metadata ready
      }
    }
    setVideoTimeSec(externalAudioTimeSec);
    captureAndAnalyzeFrame(false);
  }, [externalAudioTimeSec, uploadedVideo.durationSec, captureAndAnalyzeFrame]);

  useEffect(() => {
    const canvas = audioWaveCanvasRef.current;
    if (!canvas || !audioInfo) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = 86;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    const raw = audioInfo.buffer.getChannelData(0);
    const padL = 36;
    const padR = 10;
    const plotW = w - padL - padR;
    const midY = (h - 18) / 2 + 4;
    const bins = Math.max(1, Math.floor(plotW));
    const step = Math.max(1, Math.floor(raw.length / bins));

    ctx.fillStyle = '#0f766e';
    for (let px = 0; px < bins; px++) {
      const start = Math.floor((px / bins) * raw.length);
      let minV = 1;
      let maxV = -1;
      for (let i = start; i < Math.min(raw.length, start + step); i++) {
        const v = raw[i];
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      const y1 = midY - Math.max(-1, Math.min(1, maxV)) * 28;
      const y2 = midY - Math.max(-1, Math.min(1, minV)) * 28;
      ctx.fillRect(padL + px, y1, 1.1, Math.max(1, y2 - y1));
    }

    const activeTime = externalAudioTimeSec ?? videoTimeSec;
    const frac = uploadedVideo.durationSec > 0 ? Math.min(1, activeTime / uploadedVideo.durationSec) : 0;
    const cx = padL + frac * plotW;
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, 4);
    ctx.lineTo(cx, h - 16);
    ctx.stroke();

    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(padL, 4, plotW, h - 20);
    ctx.font = '9px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'left';
    ctx.fillText('0s', padL, h - 4);
    ctx.textAlign = 'right';
    ctx.fillText(`${uploadedVideo.durationSec.toFixed(1)}s`, padL + plotW, h - 4);
  }, [audioInfo, videoTimeSec, externalAudioTimeSec, uploadedVideo.durationSec]);

  const handleExportOriginalFramePng = () => {
    const vid = videoRef.current;
    if (!vid || vid.readyState < 2) return;
    const snap = document.createElement('canvas');
    snap.width = Math.max(128, vid.videoWidth || 320);
    snap.height = Math.max(96, vid.videoHeight || 240);
    const ctx = snap.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, snap.width, snap.height);
    exportCanvasAsPng(snap, `${uploadedVideo.name}_frame_${capturedTimeSec.toFixed(2)}s`, {
      title: `Original Video Frame — ${uploadedVideo.name}`,
      subtitle: `t = ${capturedTimeSec.toFixed(2)} s | ${resolution.width}×${resolution.height} px | ${fpsEstimate.toFixed(1)} fps`,
    });
  };

  const handleExportFftCsv = () => {
    if (!spatialResult) return;
    const rows: Array<Array<string | number>> = [];
    const W = spatialResult.width;
    const H = spatialResult.height;
    const halfU = W / 2;
    const halfV = H / 2;
    for (let y = 0; y < H; y++) {
      const v = halfV - y;
      for (let x = 0; x < W; x++) {
        const u = x - halfU;
        const idx = y * W + x;
        rows.push([
          u,
          v,
          spatialResult.rawMagnitude[idx].toExponential(4),
          spatialResult.magnitudeNorm[idx].toFixed(5),
        ]);
      }
    }
    exportTableAsCsv(
      ['u_cycles_per_width', 'v_cycles_per_height', 'magnitude_linear', 'log_magnitude_norm'],
      rows,
      `${uploadedVideo.name}_2d_fft_${W}x${H}_t${capturedTimeSec.toFixed(2)}s.csv`
    );
  };

  return (
    <section
      data-testid="video-analysis-panel"
      className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <Film className="w-4 h-4 text-[#1d5bbf]" />
          <div>
            <h2 className="text-[14px] font-bold text-[#13253b]">
              Video Input &amp; Adaptive 2D Spatial-Frequency Analysis
            </h2>
            <p className="text-[11px] text-slate-500">
              Preserves exact aspect ratio up to 1040×1040 px (no upscaling, no square distortion). Independent power-of-2 zero-padding for rectangular 2D FFT.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Video processing quality mode"
            data-testid="video-quality-select"
            value={qualityMode}
            onChange={(e) => setQualityMode(e.target.value as VideoQualityMode)}
            className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-medium text-[#163458]"
          >
            <option value="high">High Quality (≤1040px)</option>
            <option value="balanced">Balanced (≤520px)</option>
            <option value="performance">Performance (≤260px)</option>
          </select>

          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setScaleMode('log')}
              className={`px-2 py-0.5 rounded font-medium ${
                scaleMode === 'log' ? 'bg-[#163458] text-white' : 'text-slate-600'
              }`}
            >
              Log |F(u,v)|
            </button>
            <button
              type="button"
              onClick={() => setScaleMode('linear')}
              className={`px-2 py-0.5 rounded font-medium ${
                scaleMode === 'linear' ? 'bg-[#163458] text-white' : 'text-slate-600'
              }`}
            >
              Linear
            </button>
          </div>
          <button
            type="button"
            onClick={() => captureAndAnalyzeFrame(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-semibold"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Analyze Frame</span>
          </button>
        </div>
      </div>

      {/* Metadata Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5 font-mono">
        <div>
          <span className="text-slate-500 block font-sans text-[10px]">Original Res</span>
          <strong className="text-[#163458]">
            {resolution.width > 0 ? `${resolution.width} × ${resolution.height}` : 'Reading...'}
          </strong>
        </div>
        <div>
          <span className="text-slate-500 block font-sans text-[10px]">Processing Res</span>
          <strong data-testid="video-proc-res" className="text-[#1d5bbf]">
            {procDims.width > 0 ? `${procDims.width} × ${procDims.height}` : 'Adaptive'}
          </strong>
        </div>
        <div>
          <span className="text-slate-500 block font-sans text-[10px]">2D FFT Grid</span>
          <strong className="text-[#163458]">
            {spatialResult ? `${spatialResult.width} × ${spatialResult.height}` : '—'}
          </strong>
        </div>
        <div>
          <span className="text-slate-500 block font-sans text-[10px]">Duration</span>
          <strong className="text-[#163458]">{uploadedVideo.durationSec.toFixed(2)} s</strong>
        </div>
        <div>
          <span className="text-slate-500 block font-sans text-[10px]">FFT Status</span>
          <strong className={isVideoReady ? 'text-emerald-700' : 'text-slate-500'}>
            {isVideoReady ? `${frameCountProcessed} frames` : 'Init...'}
          </strong>
        </div>
        <div>
          <span className="text-slate-500 block font-sans text-[10px]">Audio Stream</span>
          <strong className="text-[#163458]">
            {audioInfo ? `${Math.round(audioInfo.sampleRate)} Hz` : 'None'}
          </strong>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-6 flex flex-col gap-2">
          <video
            ref={videoRef}
            src={uploadedVideo.objectUrl}
            controls
            muted={muteVideoElement && Boolean(audioInfo)}
            playsInline
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setResolution({ width: v.videoWidth, height: v.videoHeight });
              setIsVideoReady(true);
              setFpsEstimate(30);
              window.setTimeout(() => captureAndAnalyzeFrame(true), 120);
            }}
            onLoadedData={() => {
              setIsVideoReady(true);
              captureAndAnalyzeFrame(true);
            }}
            onPlay={() => startLiveLoop()}
            onPause={() => {
              stopLiveLoop();
              captureAndAnalyzeFrame(true);
            }}
            onEnded={() => {
              stopLiveLoop();
              captureAndAnalyzeFrame(true);
            }}
            onTimeUpdate={(e) => setVideoTimeSec(e.currentTarget.currentTime)}
            onSeeked={() => captureAndAnalyzeFrame(true)}
            className="w-full rounded-lg border border-slate-300 bg-black max-h-64 object-contain"
          />
          <div className="text-[11px] font-mono text-slate-600 flex justify-between">
            <span className="truncate">File: {uploadedVideo.name}</span>
            <span>t = {(externalAudioTimeSec ?? videoTimeSec).toFixed(2)} s</span>
          </div>
          {muteVideoElement && audioInfo && (
            <p className="text-[10px] text-slate-500">
              Video element audio is muted while the dedicated audio player below handles synchronized audio playback without overlap.
            </p>
          )}
        </div>

        <div className="lg:col-span-6 grid grid-cols-2 gap-2.5">
          <div className="border border-slate-200 rounded-lg p-2 flex flex-col gap-1.5 bg-[#fafcfe]">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-[#163458] truncate">
                Frame {procDims.width > 0 ? `(${procDims.width}×${procDims.height})` : ''}
              </span>
              {isVideoReady && (
                <button
                  type="button"
                  data-testid="export-video-frame-png"
                  onClick={handleExportOriginalFramePng}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[10px] text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-2.5 h-2.5" />
                  <span>PNG</span>
                </button>
              )}
            </div>
            <div className="flex items-center justify-center bg-slate-900 rounded border border-slate-300 min-h-[160px] max-h-[240px] p-1 overflow-hidden">
              <canvas
                ref={frameCanvasRef}
                className="max-w-full max-h-[228px] w-auto h-auto object-contain"
              />
            </div>
            <span className="text-[10px] font-mono text-slate-500">
              t = {capturedTimeSec.toFixed(2)} s · Aspect {(resolution.width / Math.max(1, resolution.height)).toFixed(2)}
            </span>
          </div>

          <div className="border border-slate-200 rounded-lg p-2 flex flex-col gap-1.5 bg-[#fafcfe]">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-[#163458] truncate">
                2D Spatial FFT
              </span>
              {spatialResult && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="export-video-fft-png"
                    onClick={() => {
                      if (fftCanvasRef.current) {
                        exportCanvasAsPng(fftCanvasRef.current, `${uploadedVideo.name}_spatial_fft_t${capturedTimeSec.toFixed(2)}s`, {
                          title: `2D Spatial-Frequency Spectrum — ${uploadedVideo.name}`,
                          subtitle: `t=${capturedTimeSec.toFixed(2)}s | ${scaleMode.toUpperCase()} |F(u,v)| | ${spatialResult.width}×${spatialResult.height} padded FFT`,
                          equation: 'Centered rectangular 2D DFT (Hann-windowed BT.601 luma)',
                        });
                      }
                    }}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[10px] text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="w-2.5 h-2.5" />
                    <span>PNG</span>
                  </button>
                  <button
                    type="button"
                    data-testid="export-video-fft-csv"
                    onClick={handleExportFftCsv}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[10px] text-slate-700 hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="w-2.5 h-2.5" />
                    <span>CSV</span>
                  </button>
                </div>
              )}
            </div>
            <div className="flex items-center justify-center bg-slate-900 rounded border border-slate-300 min-h-[160px] max-h-[240px] p-1 overflow-hidden">
              <canvas
                ref={fftCanvasRef}
                data-testid="video-spatial-fft-canvas"
                className="max-w-full max-h-[228px] w-auto h-auto object-contain"
              />
            </div>
            {spatialResult ? (
              <div className="text-[10px] font-mono text-slate-600 flex justify-between">
                <span>DC: {(spatialResult.dcEnergyRatio * 100).toFixed(1)}%</span>
                <span>Hi: {(spatialResult.highFreqEnergyRatio * 100).toFixed(1)}%</span>
              </div>
            ) : (
              <span className="text-[10px] text-slate-500">Play or click Analyze</span>
            )}
          </div>
        </div>
      </div>

      {/* Synced Audio Track Waveform from Video */}
      <div className="border border-slate-200 rounded-lg p-2.5 flex flex-col gap-1.5 bg-[#fafcfe]">
        <div className="text-[11px] font-semibold text-[#0f766e]">
          Embedded Video Audio Track (Temporal Frequency Domain · Synced to Video Timeline)
        </div>
        {audioInfo ? (
          <canvas ref={audioWaveCanvasRef} className="w-full h-[86px] block" />
        ) : (
          <p className="text-xs text-slate-500">{audioNote}</p>
        )}
      </div>
    </section>
  );
};
