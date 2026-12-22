import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { computeSTFT } from '../../dsp/fft';
import { exportCanvasAsPng } from '../../dsp/exportUtils';
import type { SignalData } from '../../dsp/types';

interface WaterfallPlotProps {
  signal: SignalData;
  heightClass?: string;
  compact?: boolean;
  /** Optional playback cursor position in seconds for real-time audio sync. */
  playbackTimeSec?: number | null;
}

type ColorScaleName = 'viridis' | 'thermal' | 'ocean';

function mapColor(norm: number, scale: ColorScaleName): [number, number, number] {
  const t = Math.max(0, Math.min(1, norm));
  if (scale === 'thermal') {
    const r = Math.round(255 * Math.min(1, t * 1.8));
    const g = Math.round(255 * Math.max(0, Math.min(1, (t - 0.35) * 1.8)));
    const b = Math.round(255 * Math.max(0, (t - 0.72) * 3.5));
    return [r, g, b];
  }
  if (scale === 'ocean') {
    const r = Math.round(15 + 220 * Math.pow(t, 2.2));
    const g = Math.round(35 + 200 * Math.pow(t, 1.1));
    const b = Math.round(80 + 175 * Math.sqrt(t));
    return [r, g, b];
  }
  // Viridis-inspired ramp
  const r = Math.round(68 + 185 * Math.pow(t, 1.5));
  const g = Math.round(1 + 215 * Math.sin(t * Math.PI * 0.78));
  const b = Math.round(84 + 90 * Math.sin(t * Math.PI) - 60 * t * t);
  return [Math.max(0, Math.min(255, r)), Math.max(0, Math.min(255, g)), Math.max(0, Math.min(255, b))];
}

function formatTimeTick(sec: number, totalSpanSec: number): string {
  if (totalSpanSec >= 2) return `${sec.toFixed(1)}s`;
  return `${(sec * 1000).toFixed(0)}ms`;
}

function drawColorbar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  barW: number,
  barH: number,
  minDb: number,
  maxDb: number,
  scale: ColorScaleName
) {
  const steps = Math.max(16, Math.round(barH));
  for (let i = 0; i < steps; i++) {
    const frac = 1 - i / Math.max(1, steps - 1);
    const [r, g, b] = mapColor(frac, scale);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(x, y + (i / steps) * barH, barW, Math.ceil(barH / steps) + 0.5);
  }
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, barW, barH);

  ctx.font = '9px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${maxDb.toFixed(0)} dB`, x + barW + 4, y + 4);
  ctx.fillText(`${((maxDb + minDb) / 2).toFixed(0)} dB`, x + barW + 4, y + barH / 2);
  ctx.fillText(`${minDb.toFixed(0)} dB`, x + barW + 4, y + barH - 4);
}

export const WaterfallPlot: React.FC<WaterfallPlotProps> = ({
  signal,
  heightClass = 'h-60',
  compact = false,
  playbackTimeSec = null,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewType, setViewType] = useState<'spectrogram' | 'waterfall3d'>('spectrogram');
  const [windowSize, setWindowSize] = useState<number>(256);
  const [overlapRatio, setOverlapRatio] = useState<number>(0.75);
  const [colorScale, setColorScale] = useState<ColorScaleName>('viridis');
  const [maxFreqSpanRatio, setMaxFreqSpanRatio] = useState<number>(0.3);
  const [probe, setProbe] = useState<{ tSec: number; freqHz: number; db: number } | null>(null);

  const stft = useMemo(
    () =>
      computeSTFT(signal, {
        windowSize,
        overlapRatio,
        fftSize: Math.max(256, windowSize),
        windowType: 'hann',
      }),
    [signal, windowSize, overlapRatio]
  );

  const maxFreqBin = useMemo(() => {
    const nyquist = signal.fs / 2;
    const targetMax = Math.max(
      signal.metadata.carrierFreqHz ? Math.min(nyquist, signal.metadata.carrierFreqHz * 1.8) : 350,
      nyquist * maxFreqSpanRatio
    );
    const df = stft.freqResolutionHz;
    return Math.min(stft.numFreqBins - 1, Math.max(10, Math.ceil(targetMax / df)));
  }, [signal.fs, signal.metadata.carrierFreqHz, maxFreqSpanRatio, stft]);

  const timeStart = stft.times[0] ?? 0;
  const timeEnd = stft.times[Math.max(0, stft.numTimeFrames - 1)] ?? signal.samples.length / signal.fs;
  const timeSpan = Math.max(1e-6, timeEnd - timeStart);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width));
    const h = Math.max(160, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Find min/max dB for color normalization
    let maxDb = -100;
    for (let fIdx = 0; fIdx < stft.numTimeFrames; fIdx++) {
      const row = fIdx * stft.numFreqBins;
      for (let k = 0; k <= maxFreqBin; k++) {
        const val = stft.magnitudesDb[row + k];
        if (val > maxDb) maxDb = val;
      }
    }
    const minDb = maxDb - 60;
    const useSeconds = timeSpan >= 2;
    const timeUnitLabel = useSeconds ? 'Time (s)' : 'Time (ms)';

    if (viewType === 'spectrogram') {
      const padL = 56;
      const padR = 58;
      const padT = 14;
      const padB = 38;
      const plotW = Math.max(80, w - padL - padR);
      const plotH = Math.max(60, h - padT - padB);

      const cellW = plotW / Math.max(1, stft.numTimeFrames);
      const cellH = plotH / Math.max(1, maxFreqBin + 1);

      for (let tIdx = 0; tIdx < stft.numTimeFrames; tIdx++) {
        const row = tIdx * stft.numFreqBins;
        const x = padL + tIdx * cellW;
        for (let k = 0; k <= maxFreqBin; k++) {
          const db = stft.magnitudesDb[row + k];
          const norm = (db - minDb) / Math.max(1e-6, maxDb - minDb);
          const [r, g, b] = mapColor(norm, colorScale);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          const y = padT + plotH - (k + 1) * cellH;
          ctx.fillRect(x, y, Math.ceil(cellW + 0.5), Math.ceil(cellH + 0.5));
        }
      }

      // Playback cursor synchronized to audio timeline
      if (playbackTimeSec !== null && playbackTimeSec >= 0) {
        const frac = (playbackTimeSec - timeStart) / timeSpan;
        if (frac >= 0 && frac <= 1) {
          const cx = padL + frac * plotW;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx, padT);
          ctx.lineTo(cx, padT + plotH);
          ctx.stroke();
          ctx.strokeStyle = '#e11d48';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx, padT);
          ctx.lineTo(cx, padT + plotH);
          ctx.stroke();
        }
      }

      // Border
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.strokeRect(padL, padT, plotW, plotH);

      // Y-axis Frequency ticks (non-overlapping)
      const yTickCount = Math.max(3, Math.min(5, Math.floor(plotH / 34)));
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let i = 0; i <= yTickCount; i++) {
        const frac = i / yTickCount;
        const y = padT + plotH - frac * plotH;
        const freq = frac * (stft.frequencies[maxFreqBin] ?? 0);
        ctx.strokeStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(padL - 3, y);
        ctx.lineTo(padL, y);
        ctx.stroke();
        ctx.fillText(freq >= 1000 ? `${(freq / 1000).toFixed(1)}k` : `${freq.toFixed(0)}`, padL - 6, y);
      }

      // Rotated Y-axis label
      ctx.save();
      ctx.translate(13, padT + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 10px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = '#163458';
      ctx.fillText('Frequency (Hz)', 0, 0);
      ctx.restore();

      // X-axis Time ticks aligned to exact frame edges
      const xTickCount = Math.max(3, Math.min(5, Math.floor(plotW / 68)));
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= xTickCount; i++) {
        const frac = i / xTickCount;
        const x = padL + frac * plotW;
        const tVal = timeStart + frac * timeSpan;
        ctx.strokeStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(x, padT + plotH);
        ctx.lineTo(x, padT + plotH + 3);
        ctx.stroke();
        ctx.fillText(formatTimeTick(tVal, timeSpan), x, padT + plotH + 5);
      }

      // X-axis title
      ctx.font = 'bold 10px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = '#163458';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(timeUnitLabel, padL + plotW / 2, h - 3);

      // dB Colorbar Legend
      drawColorbar(ctx, padL + plotW + 10, padT, 10, plotH, minDb, maxDb, colorScale);
    } else {
      // 3D Stacked Waterfall Ridge Plot — chronological with calibrated Freq, Time & dB colorbar
      const padL = 36;
      const padR = 62;
      const padT = 20;
      const padB = 38;
      const availW = Math.max(120, w - padL - padR);
      const availH = Math.max(90, h - padT - padB);
      const baseW = availW * 0.72;
      const baseH = availH * 0.56;
      const skewX = availW * 0.25;
      const skewY = availH * 0.36;

      const sliceStep = Math.max(1, Math.floor(stft.numTimeFrames / 22));
      const slices: number[] = [];
      // Back-to-front painter's algorithm: earliest time (t_min) at back-top-right, latest (t_max) at front
      // so all curves read chronologically along the depth axis
      for (let i = stft.numTimeFrames - 1; i >= 0; i -= sliceStep) {
        slices.push(i);
      }
      if (slices[slices.length - 1] !== 0) slices.push(0);

      const originX = padL;
      const originY = h - padB;

      // Floor grid with subtle depth lines
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.lineTo(originX + baseW, originY);
      ctx.lineTo(originX + baseW + skewX, originY - skewY);
      ctx.lineTo(originX + skewX, originY - skewY);
      ctx.closePath();
      ctx.stroke();

      // Depth guide ticks
      ctx.strokeStyle = '#e2e8f0';
      for (let d = 1; d < 4; d++) {
        const dr = d / 4;
        ctx.beginPath();
        ctx.moveTo(originX + dr * skewX, originY - dr * skewY);
        ctx.lineTo(originX + baseW + dr * skewX, originY - dr * skewY);
        ctx.stroke();
      }

      // Highlight nearest slice if playback cursor is active
      let activeSliceIdx = -1;
      if (playbackTimeSec !== null && playbackTimeSec >= 0) {
        const targetIdx = Math.round(((playbackTimeSec - timeStart) / timeSpan) * (stft.numTimeFrames - 1));
        let bestDist = Infinity;
        for (const sIdx of slices) {
          const dist = Math.abs(sIdx - targetIdx);
          if (dist < bestDist) {
            bestDist = dist;
            activeSliceIdx = sIdx;
          }
        }
      }

      for (let s = 0; s < slices.length; s++) {
        const tIdx = slices[s];
        const depthRatio = tIdx / Math.max(1, stft.numTimeFrames - 1);
        const baseX = originX + depthRatio * skewX;
        const baseY = originY - depthRatio * skewY;
        const row = tIdx * stft.numFreqBins;
        const isCursorSlice = tIdx === activeSliceIdx;

        // Filled white mask behind each ridge for hidden-surface clarity
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        let peakNorm = 0;
        for (let k = 0; k <= maxFreqBin; k++) {
          const fRatio = k / Math.max(1, maxFreqBin);
          const db = stft.magnitudesDb[row + k];
          const norm = Math.max(0, Math.min(1, (db - minDb) / Math.max(1e-6, maxDb - minDb)));
          if (norm > peakNorm) peakNorm = norm;
          const x = baseX + fRatio * baseW;
          const y = baseY - norm * baseH;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(baseX + baseW, baseY);
        ctx.closePath();
        ctx.fillStyle = isCursorSlice ? 'rgba(255, 228, 230, 0.92)' : 'rgba(255, 255, 255, 0.92)';
        ctx.fill();

        const [r, g, b] = mapColor(peakNorm * 0.82 + 0.18, colorScale);
        ctx.strokeStyle = isCursorSlice ? '#e11d48' : `rgb(${r},${g},${b})`;
        ctx.lineWidth = isCursorSlice ? 2.2 : 1.35;
        ctx.beginPath();
        for (let k = 0; k <= maxFreqBin; k++) {
          const fRatio = k / Math.max(1, maxFreqBin);
          const db = stft.magnitudesDb[row + k];
          const norm = Math.max(0, Math.min(1, (db - minDb) / Math.max(1e-6, maxDb - minDb)));
          const x = baseX + fRatio * baseW;
          const y = baseY - norm * baseH;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Calibrated Frequency axis ticks along front edge
      const maxFreqHz = stft.frequencies[maxFreqBin] ?? 0;
      const fTicks = 4;
      ctx.font = '9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= fTicks; i++) {
        const fr = i / fTicks;
        const tx = originX + fr * baseW;
        const freq = fr * maxFreqHz;
        ctx.strokeStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(tx, originY);
        ctx.lineTo(tx, originY + 3);
        ctx.stroke();
        ctx.fillText(freq >= 1000 ? `${(freq / 1000).toFixed(1)}k` : `${freq.toFixed(0)}`, tx, originY + 5);
      }

      // Frequency Axis Title
      ctx.font = 'bold 10px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = '#163458';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('Frequency (Hz)', originX + baseW / 2, h - 3);

      // Calibrated Time ticks along oblique right edge
      ctx.font = '9px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (let d = 0; d <= 2; d++) {
        const dr = d / 2;
        const tx = originX + baseW + dr * skewX;
        const ty = originY - dr * skewY;
        const tVal = timeStart + dr * timeSpan;
        ctx.fillText(formatTimeTick(tVal, timeSpan), tx + 5, ty);
      }

      // Magnitude / dB label on left
      ctx.save();
      ctx.translate(12, originY - baseH * 0.55);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.font = 'bold 9.5px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = '#163458';
      ctx.fillText('Magnitude (dB)', 0, 0);
      ctx.restore();

      // Colorbar legend on right
      drawColorbar(ctx, w - 52, padT + 4, 9, availH - 12, minDb, maxDb, colorScale);
    }
  }, [stft, maxFreqBin, viewType, colorScale, playbackTimeSec, timeStart, timeSpan]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (viewType !== 'spectrogram') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const padL = 56;
    const padR = 58;
    const padT = 14;
    const padB = 38;
    const plotW = rect.width - padL - padR;
    const plotH = rect.height - padT - padB;
    if (x < padL || x > padL + plotW || y < padT || y > padT + plotH) {
      setProbe(null);
      return;
    }
    const tIdx = Math.min(
      stft.numTimeFrames - 1,
      Math.max(0, Math.floor(((x - padL) / plotW) * stft.numTimeFrames))
    );
    const fIdx = Math.min(
      maxFreqBin,
      Math.max(0, Math.floor((1 - (y - padT) / plotH) * (maxFreqBin + 1)))
    );
    setProbe({
      tSec: stft.times[tIdx] ?? 0,
      freqHz: stft.frequencies[fIdx] ?? 0,
      db: stft.magnitudesDb[tIdx * stft.numFreqBins + fIdx] ?? -100,
    });
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    exportCanvasAsPng(canvas, `${signal.metadata.id}_waterfall_${viewType}`, {
      title: `${signal.metadata.label} — ${viewType === 'spectrogram' ? '2D Spectrogram' : '3D Waterfall'}`,
      subtitle: `fs=${signal.fs} Hz | Win=${windowSize} | Δf=${stft.freqResolutionHz.toFixed(1)} Hz | Δt=${(stft.timeResolutionSec * 1000).toFixed(1)} ms`,
      equation: signal.metadata.equation,
      units: 'dB magnitude vs Time & Frequency',
    });
  };

  return (
    <div className="flex flex-col gap-1.5">
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2 font-mono">
            <span>Δt={(stft.timeResolutionSec * 1000).toFixed(1)} ms</span>
            <span aria-hidden="true">·</span>
            <span>Δf={stft.freqResolutionHz.toFixed(1)} Hz</span>
            {probe && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#1d5bbf] font-medium">
                  ({formatTimeTick(probe.tSec, timeSpan)}, {probe.freqHz.toFixed(0)}Hz) = {probe.db.toFixed(1)} dB
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setViewType('spectrogram')}
                className={`px-2 py-0.5 rounded text-xs transition-colors ${
                  viewType === 'spectrogram' ? 'bg-white text-slate-900 shadow-2xs font-medium' : 'text-slate-600'
                }`}
              >
                2D Heatmap
              </button>
              <button
                type="button"
                onClick={() => setViewType('waterfall3d')}
                className={`px-2 py-0.5 rounded text-xs transition-colors ${
                  viewType === 'waterfall3d' ? 'bg-white text-slate-900 shadow-2xs font-medium' : 'text-slate-600'
                }`}
              >
                3D Waterfall
              </button>
            </div>

            <select
              aria-label="STFT window size"
              value={windowSize}
              onChange={(e) => setWindowSize(Number(e.target.value))}
              className="px-2 py-0.5 rounded border border-slate-200 bg-white text-xs font-mono text-slate-700"
            >
              <option value={64}>Win 64</option>
              <option value={128}>Win 128</option>
              <option value={256}>Win 256</option>
              <option value={512}>Win 512</option>
            </select>

            <select
              aria-label="STFT overlap"
              value={overlapRatio}
              onChange={(e) => setOverlapRatio(Number(e.target.value))}
              className="px-2 py-0.5 rounded border border-slate-200 bg-white text-xs font-mono text-slate-700"
            >
              <option value={0.5}>50% Ovlp</option>
              <option value={0.75}>75% Ovlp</option>
              <option value={0.85}>85% Ovlp</option>
            </select>

            <select
              aria-label="Color scale"
              value={colorScale}
              onChange={(e) => setColorScale(e.target.value as ColorScaleName)}
              className="px-2 py-0.5 rounded border border-slate-200 bg-white text-xs text-slate-700"
            >
              <option value="viridis">Viridis</option>
              <option value="thermal">Thermal</option>
              <option value="ocean">Ocean</option>
            </select>

            <select
              aria-label="Waterfall frequency span"
              value={maxFreqSpanRatio}
              onChange={(e) => setMaxFreqSpanRatio(Number(e.target.value))}
              className="px-2 py-0.5 rounded border border-slate-200 bg-white text-xs text-slate-700"
            >
              <option value={0.2}>Low Span</option>
              <option value={0.3}>Med Span</option>
              <option value={0.6}>Wide Span</option>
              <option value={1.0}>Full Span</option>
            </select>

            <button
              type="button"
              onClick={handleExportPng}
              title="Export Spectrogram / Waterfall as PNG"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium text-[#163458]"
            >
              <Download className="w-3 h-3" />
              <span>PNG</span>
            </button>
          </div>
        </div>
      )}

      <div className={`relative w-full ${heightClass}`}>
        <canvas
          ref={canvasRef}
          data-testid="waterfall-canvas"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setProbe(null)}
          className="w-full h-full cursor-crosshair block"
        />
      </div>
    </div>
  );
};
