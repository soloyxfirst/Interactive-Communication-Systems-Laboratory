import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Pause, Play, Square, Upload, Volume2 } from 'lucide-react';
import { exportCanvasAsPng, exportSignalAsCsv, type NotebookLmAudioMeta } from '../dsp/exportUtils';
import { computeSpectrum } from '../dsp/fft';
import type { SignalData } from '../dsp/types';
import { decodeUploadedAudioFile, type UploadedAudioAsset } from '../utils/audioUpload';
import { WaterfallPlot } from './charts/WaterfallPlot';

export interface AudioPlayerControlHandle {
  togglePlay: () => void;
  pause: () => void;
  stop: () => void;
  seek: (sec: number) => void;
}

interface AudioPlayerPanelProps {
  /** Called whenever a real audio file is uploaded and decoded, providing metadata and full UploadedAudioAsset. */
  onAudioLoaded?: (
    meta: NotebookLmAudioMeta,
    previewSamples: Float64Array,
    originalBuffer: AudioBuffer,
    asset: UploadedAudioAsset
  ) => void;
  /** Controlled uploaded audio asset (persisted across tabs in App.tsx) */
  uploadedAudio?: UploadedAudioAsset | null;
  /** External AudioBuffer if already loaded elsewhere (e.g., embedded video audio track or reconstructed output). */
  externalBuffer?: AudioBuffer | null;
  externalLabel?: string;
  externalFormat?: string;
  /** Optional custom heading and subtitle. */
  title?: string;
  subtitle?: string;
  allowUpload?: boolean;
  emptyMessage?: string;
  externalError?: string | null;
  /** Called on playback state updates for syncing video timeline or top Play button. */
  onPlaybackStateChange?: (state: {
    isPlaying: boolean;
    isPaused: boolean;
    currentTimeSec: number;
    durationSec: number;
  }) => void;
  /** Imperative handle so the Input toolbar Play/Listen button controls this single audio instance. */
  controlRef?: React.MutableRefObject<AudioPlayerControlHandle | null>;
}

type AudioMode = 'original' | 'processed' | 'reconstructed';

function formatSec(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}

function formatAxisTick(sec: number, durationSec: number): string {
  if (durationSec < 2) {
    return `${Math.round(sec * 1000)} ms`;
  }
  if (durationSec < 60) {
    return `${sec.toFixed(1)} s`;
  }
  return formatSec(sec);
}

export const AudioPlayerPanel: React.FC<AudioPlayerPanelProps> = ({
  onAudioLoaded,
  uploadedAudio = null,
  externalBuffer = null,
  externalLabel,
  externalFormat,
  title = 'Real Audio Playback & Synchronized Frequency Analysis',
  subtitle = 'Uses native <audio> playback for continuous 1× original audio without stuttering, synced directly to waveform, FFT & spectrogram.',
  allowUpload = true,
  emptyMessage = 'Upload any audio recording (WAV, MP3, OGG, M4A) to listen continuously at true 1× speed and inspect its synchronized time waveform, instantaneous FFT spectrum, and STFT spectrogram.',
  externalError = null,
  onPlaybackStateChange,
  controlRef,
}) => {
  const [localAsset, setLocalAsset] = useState<UploadedAudioAsset | null>(uploadedAudio);
  const activeAsset = uploadedAudio ?? localAsset;
  const activeBuffer = externalBuffer ?? activeAsset?.buffer ?? null;
  const activeObjectUrl = !externalBuffer ? activeAsset?.objectUrl ?? null : null;
  const activeFileName = externalBuffer ? externalLabel ?? 'Audio Buffer' : activeAsset?.fileName ?? '';
  const activeFormat = externalBuffer ? externalFormat ?? 'PCM Audio' : activeAsset?.mimeType ?? '';

  const [mode, setMode] = useState<AudioMode>('original');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Native <audio> element for rock-solid original file playback (fixes stuttering/repeating chunks)
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  // Single persistent Web Audio context strictly for filtered preview modes or raw AudioBuffer sources
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const offsetRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const localOwnedUrlRef = useRef<string | null>(null);

  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const specCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevBufferRef = useRef<AudioBuffer | null>(activeBuffer);

  // Keep native element vs Web Audio selection clear:
  // Original file playback ALWAYS uses native <audio> when objectUrl is available!
  const useNativeAudio = Boolean(activeObjectUrl && mode === 'original');

  const cancelRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopWebAudioSource = useCallback(() => {
    if (sourceRef.current) {
      try {
        sourceRef.current.onended = null;
        sourceRef.current.stop();
        sourceRef.current.disconnect();
      } catch {
        // Already stopped
      }
      sourceRef.current = null;
    }
  }, []);

  const pauseNativeAudio = useCallback(() => {
    const el = audioElRef.current;
    if (el && !el.paused) {
      el.pause();
    }
  }, []);

  const stopAllPlayback = useCallback(() => {
    cancelRaf();
    stopWebAudioSource();
    pauseNativeAudio();
    isPlayingRef.current = false;
  }, [cancelRaf, stopWebAudioSource, pauseNativeAudio]);

  // Clean up local object URL & persistent context only on unmount
  useEffect(() => {
    return () => {
      cancelRaf();
      stopWebAudioSource();
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
      if (localOwnedUrlRef.current) {
        URL.revokeObjectURL(localOwnedUrlRef.current);
        localOwnedUrlRef.current = null;
      }
    };
  }, [cancelRaf, stopWebAudioSource]);

  // Sync controlled uploadedAudio prop
  useEffect(() => {
    if (uploadedAudio !== undefined && uploadedAudio !== localAsset) {
      setLocalAsset(uploadedAudio);
    }
  }, [uploadedAudio, localAsset]);

  // Reset timeline cleanly when active buffer changes
  useEffect(() => {
    if (activeBuffer !== prevBufferRef.current) {
      prevBufferRef.current = activeBuffer;
      stopAllPlayback();
      if (audioElRef.current) {
        try {
          audioElRef.current.currentTime = 0;
        } catch {
          // Ignore before metadata ready
        }
      }
      setIsPlaying(false);
      setIsPaused(false);
      setCurrentTimeSec(0);
      offsetRef.current = 0;
    }
  }, [activeBuffer, stopAllPlayback]);

  // Apply volume live to whichever playback engine is active
  useEffect(() => {
    if (gainRef.current) {
      gainRef.current.gain.value = volume;
    }
    if (audioElRef.current) {
      audioElRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [volume]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    stopAllPlayback();
    setIsPlaying(false);
    setIsPaused(false);
    offsetRef.current = 0;
    setCurrentTimeSec(0);

    try {
      const asset = await decodeUploadedAudioFile(file);
      // Only revoke local owned URL when uncontrolled
      if (!onAudioLoaded && localOwnedUrlRef.current) {
        URL.revokeObjectURL(localOwnedUrlRef.current);
      }
      if (!onAudioLoaded) {
        localOwnedUrlRef.current = asset.objectUrl;
      }
      setLocalAsset(asset);
      setMode('original');

      onAudioLoaded?.(
        {
          fileName: asset.fileName,
          format: asset.mimeType,
          durationSec: asset.durationSec,
          sampleRateHz: asset.sampleRate,
          channels: asset.channels,
          experimentName: 'Real Audio Signal Analysis',
          relatedNotes: `Decoded at native ${asset.sampleRate} Hz (${asset.channels} ch, ${asset.durationSec.toFixed(2)}s)`,
          classification: 'original-uploaded-audio',
        },
        asset.previewSamples,
        asset.buffer,
        asset
      );
    } catch {
      setErrorMsg('Unable to decode this audio file. Please choose a valid WAV, MP3, OGG, or M4A recording.');
    }
  };

  const getOrCreateAudioContext = useCallback(() => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  const startPlayback = useCallback(
    (startOffset: number, overrideMode?: AudioMode) => {
      if (!activeBuffer) return;
      const targetMode = overrideMode ?? mode;
      const shouldUseNative = Boolean(activeObjectUrl && targetMode === 'original');

      stopAllPlayback();

      const clampedStart = Math.max(0, Math.min(Math.max(0, activeBuffer.duration - 0.01), startOffset));
      offsetRef.current = clampedStart;
      setCurrentTimeSec(clampedStart);
      setErrorMsg(null);

      if (shouldUseNative && audioElRef.current) {
        const el = audioElRef.current;
        el.volume = Math.max(0, Math.min(1, volume));
        el.playbackRate = 1.0;
        try {
          if (Math.abs(el.currentTime - clampedStart) > 0.05) {
            el.currentTime = clampedStart;
          }
        } catch {
          // Safe fallback if metadata still loading
        }
        isPlayingRef.current = true;
        setIsPlaying(true);
        setIsPaused(false);
        const playPromise = el.play();
        if (playPromise) {
          playPromise.catch(() => {
            isPlayingRef.current = false;
            setIsPlaying(false);
            setErrorMsg('Playback was blocked by browser autoplay rules. Click Play again to start audio.');
          });
        }
        const tickNative = () => {
          if (!audioElRef.current || audioElRef.current.paused || !isPlayingRef.current) return;
          setCurrentTimeSec(audioElRef.current.currentTime);
          rafRef.current = requestAnimationFrame(tickNative);
        };
        rafRef.current = requestAnimationFrame(tickNative);
        return;
      }

      // Single persistent AudioContext for filtered modes or raw AudioBuffer sources (e.g. embedded video audio / reconstructed output)
      const ctx = getOrCreateAudioContext();
      const src = ctx.createBufferSource();
      src.buffer = activeBuffer;
      src.loop = false;

      const gain = ctx.createGain();
      gain.gain.value = volume;
      gainRef.current = gain;

      if (targetMode === 'original') {
        src.connect(gain);
      } else if (targetMode === 'processed') {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 300;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3400;
        src.connect(hp);
        hp.connect(lp);
        lp.connect(gain);
      } else {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 4000;
        lp.Q.value = 0.707;
        src.connect(lp);
        lp.connect(gain);
      }

      gain.connect(ctx.destination);
      startedAtRef.current = ctx.currentTime;
      sourceRef.current = src;
      isPlayingRef.current = true;
      setIsPlaying(true);
      setIsPaused(false);

      src.onended = () => {
        if (sourceRef.current === src) {
          cancelRaf();
          sourceRef.current = null;
          isPlayingRef.current = false;
          setIsPlaying(false);
          setIsPaused(false);
          offsetRef.current = 0;
          setCurrentTimeSec(0);
        }
      };

      src.start(0, clampedStart);

      const tickWebAudio = () => {
        if (!audioCtxRef.current || !isPlayingRef.current || !sourceRef.current) return;
        const elapsed = audioCtxRef.current.currentTime - startedAtRef.current;
        const pos = Math.min(activeBuffer.duration, offsetRef.current + elapsed);
        setCurrentTimeSec(pos);
        if (pos < activeBuffer.duration) {
          rafRef.current = requestAnimationFrame(tickWebAudio);
        }
      };
      rafRef.current = requestAnimationFrame(tickWebAudio);
    },
    [activeBuffer, activeObjectUrl, mode, volume, stopAllPlayback, getOrCreateAudioContext, cancelRaf]
  );

  const handlePause = useCallback(() => {
    if (!isPlayingRef.current) return;
    if (useNativeAudio && audioElRef.current) {
      const pos = audioElRef.current.currentTime;
      audioElRef.current.pause();
      cancelRaf();
      offsetRef.current = pos;
      setCurrentTimeSec(pos);
    } else if (audioCtxRef.current) {
      const elapsed = audioCtxRef.current.currentTime - startedAtRef.current;
      const pos = Math.min(activeBuffer?.duration ?? 0, offsetRef.current + elapsed);
      offsetRef.current = pos;
      setCurrentTimeSec(pos);
      cancelRaf();
      stopWebAudioSource();
    }
    isPlayingRef.current = false;
    setIsPlaying(false);
    setIsPaused(true);
  }, [useNativeAudio, activeBuffer, cancelRaf, stopWebAudioSource]);

  const handleStop = useCallback(() => {
    stopAllPlayback();
    if (audioElRef.current) {
      try {
        audioElRef.current.currentTime = 0;
      } catch {
        // Ignore before metadata
      }
    }
    setIsPlaying(false);
    setIsPaused(false);
    offsetRef.current = 0;
    setCurrentTimeSec(0);
  }, [stopAllPlayback]);

  const seekToTime = useCallback(
    (nextSec: number) => {
      if (!activeBuffer) return;
      const clamped = Math.max(0, Math.min(activeBuffer.duration, nextSec));
      offsetRef.current = clamped;
      setCurrentTimeSec(clamped);
      if (useNativeAudio && audioElRef.current) {
        try {
          audioElRef.current.currentTime = clamped;
        } catch {
          // Ignore
        }
        return;
      }
      if (isPlayingRef.current) {
        startPlayback(clamped);
      }
    },
    [activeBuffer, useNativeAudio, startPlayback]
  );

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    seekToTime(parseFloat(e.target.value));
  };

  const handleWaveformSeek = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = waveCanvasRef.current;
    if (!canvas || !activeBuffer) return;
    const rect = canvas.getBoundingClientRect();
    const padL = 42;
    const padR = 12;
    const plotW = Math.max(1, rect.width - padL - padR);
    const x = e.clientX - rect.left;
    const frac = Math.max(0, Math.min(1, (x - padL) / plotW));
    seekToTime(frac * activeBuffer.duration);
  };

  useEffect(() => {
    onPlaybackStateChange?.({
      isPlaying,
      isPaused,
      currentTimeSec,
      durationSec: activeBuffer?.duration ?? 0,
    });
  }, [isPlaying, isPaused, currentTimeSec, activeBuffer, onPlaybackStateChange]);

  useEffect(() => {
    if (!controlRef) return;
    controlRef.current = {
      togglePlay: () => {
        if (!activeBuffer) return;
        if (isPlayingRef.current) handlePause();
        else startPlayback(isPaused ? offsetRef.current : currentTimeSec);
      },
      pause: handlePause,
      stop: handleStop,
      seek: seekToTime,
    };
    return () => {
      if (controlRef) controlRef.current = null;
    };
  }, [controlRef, activeBuffer, isPaused, currentTimeSec, handlePause, handleStop, startPlayback, seekToTime]);

  // Build downsampled SignalData matching actual audio duration for synced Waterfall/STFT & CSV export
  const audioSignalForStft = useMemo<SignalData | null>(() => {
    if (!activeBuffer) return null;
    const raw = activeBuffer.getChannelData(0);
    const maxPts = 4096;
    const stride = Math.max(1, Math.ceil(raw.length / maxPts));
    const len = Math.floor(raw.length / stride);
    const samples = new Float64Array(len);
    const time = new Float64Array(len);
    const effFs = activeBuffer.sampleRate / stride;
    for (let i = 0; i < len; i++) {
      samples[i] = raw[i * stride] ?? 0;
      time[i] = i / effFs;
    }
    return {
      samples,
      time,
      fs: effFs,
      metadata: {
        id: 'real_audio_buffer',
        label: `${activeFileName || 'Uploaded Audio'} (${mode})`,
        equation: `x_{\\text{audio}}(t),\\; f_s=${Math.round(activeBuffer.sampleRate)}\\,\\text{Hz}`,
        units: 'norm',
        domainHint: 'baseband',
      },
    };
  }, [activeBuffer, activeFileName, mode]);

  // Draw full waveform envelope with live playback cursor
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas || !activeBuffer) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(96, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    const padL = 42;
    const padR = 12;
    const padT = 10;
    const padB = 22;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const midY = padT + plotH / 2;

    const raw = activeBuffer.getChannelData(0);
    const bins = Math.max(1, Math.floor(plotW));
    const samplesPerPx = Math.max(1, Math.floor(raw.length / bins));

    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(padL, midY);
    ctx.lineTo(padL + plotW, midY);
    ctx.stroke();

    ctx.fillStyle = '#1d5bbf';
    for (let px = 0; px < bins; px++) {
      const start = Math.floor((px / bins) * raw.length);
      const end = Math.min(raw.length, start + samplesPerPx);
      let minV = 1;
      let maxV = -1;
      for (let i = start; i < end; i++) {
        const v = raw[i];
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      const yTop = midY - Math.max(-1, Math.min(1, maxV)) * (plotH * 0.46);
      const yBot = midY - Math.max(-1, Math.min(1, minV)) * (plotH * 0.46);
      ctx.fillRect(padL + px, yTop, 1.1, Math.max(1, yBot - yTop));
    }

    const frac = activeBuffer.duration > 0 ? Math.max(0, Math.min(1, currentTimeSec / activeBuffer.duration)) : 0;
    const cx = padL + frac * plotW;
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, padT + plotH);
    ctx.stroke();

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);

    ctx.font = '9.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('+1.0', padL - 5, padT + 6);
    ctx.fillText('0.0', padL - 5, midY);
    ctx.fillText('-1.0', padL - 5, padT + plotH - 6);

    ctx.textBaseline = 'top';
    for (let t = 0; t <= 4; t++) {
      const f = t / 4;
      ctx.textAlign = t === 0 ? 'left' : t === 4 ? 'right' : 'center';
      ctx.fillText(formatAxisTick(f * activeBuffer.duration, activeBuffer.duration), padL + f * plotW, padT + plotH + 5);
    }
  }, [activeBuffer, currentTimeSec]);

  // Draw live sliding-window FFT spectrum synced directly to active playback clock
  useEffect(() => {
    const canvas = specCanvasRef.current;
    if (!canvas || !activeBuffer) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(96, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    const winSize = 1024;
    const raw = activeBuffer.getChannelData(0);
    const centerIdx = Math.floor(currentTimeSec * activeBuffer.sampleRate);
    const startIdx = Math.max(0, Math.min(Math.max(0, raw.length - winSize), centerIdx - winSize / 2));
    const slice = new Float64Array(winSize);
    const timeVec = new Float64Array(winSize);
    for (let i = 0; i < winSize; i++) {
      slice[i] = raw[startIdx + i] ?? 0;
      timeVec[i] = i / activeBuffer.sampleRate;
    }

    const fft = computeSpectrum(
      {
        samples: slice,
        time: timeVec,
        fs: activeBuffer.sampleRate,
        metadata: { id: 'slice', label: 'slice', equation: '', units: 'norm', domainHint: 'baseband' },
      },
      winSize,
      'hann'
    );

    const padL = 42;
    const padR = 12;
    const padT = 10;
    const padB = 22;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxHz = Math.min(activeBuffer.sampleRate / 2, 8000);
    const df = activeBuffer.sampleRate / winSize;
    const maxBin = Math.min(fft.frequencies.length - 1, Math.max(8, Math.ceil(maxHz / df)));

    let maxDb = -20;
    for (let k = 0; k <= maxBin; k++) {
      if (fft.magnitudesDb[k] > maxDb) maxDb = fft.magnitudesDb[k];
    }
    const minDb = maxDb - 65;

    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let k = 0; k <= maxBin; k++) {
      const x = padL + (k / maxBin) * plotW;
      const norm = Math.max(0, Math.min(1, (fft.magnitudesDb[k] - minDb) / Math.max(1e-6, maxDb - minDb)));
      const y = padT + (1 - norm) * plotH;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(padL, padT, plotW, plotH);

    ctx.font = '9.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i <= 4; i++) {
      const hz = (i / 4) * maxHz;
      ctx.fillText(hz >= 1000 ? `${(hz / 1000).toFixed(1)}kHz` : `${Math.round(hz)}Hz`, padL + (i / 4) * plotW, padT + plotH + 5);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${maxDb.toFixed(0)}dB`, padL - 4, padT + 6);
    ctx.fillText(`${minDb.toFixed(0)}dB`, padL - 4, padT + plotH - 6);
  }, [activeBuffer, currentTimeSec]);

  return (
    <section
      data-testid="real-audio-player-panel"
      className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3"
    >
      {/* Hidden native <audio> element driving continuous original file playback without stuttering */}
      {activeObjectUrl && (
        <audio
          ref={audioElRef}
          src={activeObjectUrl}
          preload="auto"
          data-testid="native-audio-element"
          onEnded={() => {
            cancelRaf();
            isPlayingRef.current = false;
            setIsPlaying(false);
            setIsPaused(false);
            offsetRef.current = 0;
            setCurrentTimeSec(0);
          }}
          onTimeUpdate={(e) => {
            if (useNativeAudio && isPlayingRef.current) {
              setCurrentTimeSec(e.currentTarget.currentTime);
            }
          }}
          className="hidden"
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-[#1d5bbf]" />
          <div>
            <h2 className="text-[14px] font-bold text-[#13253b]">{title}</h2>
            <p className="text-[11px] text-slate-500">{subtitle}</p>
          </div>
        </div>

        {allowUpload && (
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1d5bbf] bg-[#eef5ff] hover:bg-blue-100 text-xs font-semibold text-[#163458] cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-[#1d5bbf]" />
            <span>{activeBuffer ? 'Replace Audio' : 'Upload WAV / MP3'}</span>
            <input type="file" accept="audio/*" onChange={handleUpload} className="sr-only" />
          </label>
        )}
      </div>

      {(errorMsg || externalError) && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {externalError || errorMsg}
        </div>
      )}

      {!activeBuffer ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
          {emptyMessage}
        </div>
      ) : (
        <>
          {/* Metadata + Mode selector */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <div className="font-mono text-slate-700 truncate">
              <strong className="font-sans text-[#163458] mr-2">{activeFileName}</strong>
              {activeFormat} · {activeBuffer.duration.toFixed(2)}s · {Math.round(activeBuffer.sampleRate)} Hz · {activeBuffer.numberOfChannels} ch
              {useNativeAudio && (
                <span className="ml-2 text-emerald-700 font-semibold">· Native Stream</span>
              )}
            </div>
            <div className="inline-flex rounded border border-slate-300 bg-white p-0.5">
              {([
                ['original', 'Original'],
                ['processed', 'Processed (300–3.4kHz)'],
                ['reconstructed', 'Reconstructed (4kHz LPF)'],
              ] as Array<[AudioMode, string]>).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    const resumePos = currentTimeSec;
                    const wasPlaying = isPlayingRef.current;
                    setMode(m);
                    if (wasPlaying) {
                      startPlayback(resumePos, m);
                    }
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                    mode === m ? 'bg-[#163458] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Transport Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              {!isPlaying ? (
                <button
                  type="button"
                  data-testid="audio-play-btn"
                  onClick={() => startPlayback(isPaused ? offsetRef.current : currentTimeSec)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-semibold"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isPaused ? 'Resume' : 'Play'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="audio-pause-btn"
                  onClick={handlePause}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </button>
              )}
              <button
                type="button"
                data-testid="audio-stop-btn"
                onClick={handleStop}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                <Square className="w-3 h-3" />
                <span>Stop</span>
              </button>
            </div>

            <div className="flex-1 min-w-[180px] flex items-center gap-2">
              <span className="font-mono text-[11px] text-slate-600 tabular-nums w-12 text-right">
                {formatSec(currentTimeSec)}
              </span>
              <input
                type="range"
                aria-label="Audio playback timeline"
                min={0}
                max={activeBuffer.duration}
                step={0.02}
                value={currentTimeSec}
                onChange={handleSeek}
                className="flex-1"
              />
              <span className="font-mono text-[11px] text-slate-600 tabular-nums w-12">
                {formatSec(activeBuffer.duration)}
              </span>
            </div>

            <label className="flex items-center gap-1.5 text-[11px] font-mono text-slate-600">
              <span>Vol</span>
              <input
                type="range"
                aria-label="Audio volume"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="w-20"
              />
              <span>{Math.round(volume * 100)}%</span>
            </label>
          </div>

          {/* Synced Waveform + Live Window FFT */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="border border-slate-200 rounded-lg p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#163458]">
                  Full Audio Waveform (Click to Seek · True Duration)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (waveCanvasRef.current) {
                        exportCanvasAsPng(waveCanvasRef.current, `${activeFileName || 'audio'}_waveform`, {
                          title: `Audio Waveform — ${activeFileName}`,
                          subtitle: `${Math.round(activeBuffer.sampleRate)} Hz | ${activeBuffer.duration.toFixed(2)}s`,
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
                  >
                    <Download className="w-3 h-3" />
                    <span>PNG</span>
                  </button>
                  {audioSignalForStft && (
                    <button
                      type="button"
                      onClick={() => exportSignalAsCsv(audioSignalForStft, `${activeFileName || 'audio'}_waveform.csv`)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      <span>CSV</span>
                    </button>
                  )}
                </div>
              </div>
              <canvas
                ref={waveCanvasRef}
                data-testid="audio-waveform-canvas"
                onClick={handleWaveformSeek}
                title="Click anywhere along the waveform to seek audio playback"
                className="w-full h-28 block cursor-pointer"
              />
            </div>

            <div className="border border-slate-200 rounded-lg p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#0f766e]">
                  Live FFT Spectrum @ {formatSec(currentTimeSec)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (specCanvasRef.current) {
                      exportCanvasAsPng(specCanvasRef.current, `${activeFileName || 'audio'}_fft`, {
                        title: `Audio FFT Spectrum — ${activeFileName}`,
                        subtitle: `t=${formatSec(currentTimeSec)} | 1024-pt Hann | ${Math.round(activeBuffer.sampleRate)} Hz`,
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <Download className="w-3 h-3" />
                  <span>PNG</span>
                </button>
              </div>
              <canvas ref={specCanvasRef} className="w-full h-28 block" />
            </div>
          </div>

          {audioSignalForStft && (
            <div className="border border-slate-200 rounded-lg p-2.5 flex flex-col gap-1.5">
              <div className="text-[11px] font-semibold text-[#163458]">
                Synchronized Spectrogram / Waterfall (Cursor Tracks Playback)
              </div>
              <WaterfallPlot
                signal={audioSignalForStft}
                heightClass="h-52"
                playbackTimeSec={currentTimeSec}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
};
