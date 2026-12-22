import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Lock, Unlock } from 'lucide-react';
import { exportCanvasAsPng, exportSignalAsCsv } from '../../dsp/exportUtils';
import type { SignalData } from '../../dsp/types';
import { useTimeDomainScale } from '../TimeDomainScaleContext';

interface TimeDomainPlotProps {
  signal: SignalData;
  isExpanded?: boolean;
  heightClass?: string;
  compact?: boolean;
  /** Optional playback cursor timestamp in seconds for audio/video sync */
  playbackTimeSec?: number | null;
  /** Optional fixed scale ceiling controlled from parent */
  defaultFixedScale?: boolean;
  defaultMaxScale?: number;
  /** Hide the Fixed/Auto + Max toolbar inside tiny thumbnail preview cards */
  hideScaleToolbar?: boolean;
}

export const TimeDomainPlot: React.FC<TimeDomainPlotProps> = ({
  signal,
  heightClass = 'h-60',
  compact = false,
  playbackTimeSec = null,
  defaultFixedScale,
  defaultMaxScale,
  hideScaleToolbar = false,
}) => {
  const { scaleMode, maxAmplitudeV, setScaleMode, setMaxAmplitudeV } = useTimeDomainScale();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoomFactor, setZoomFactor] = useState<number>(compact ? 0.35 : 0.25);
  const [panRatio, setPanRatio] = useState<number>(0);
  const [showRef, setShowRef] = useState<boolean>(true);
  const [maxDraft, setMaxDraft] = useState<string>(() => String(defaultMaxScale ?? maxAmplitudeV));
  const [hoverInfo, setHoverInfo] = useState<{ tMs: number; val: number; refVal?: number } | null>(null);

  const lockScale = defaultFixedScale !== undefined ? defaultFixedScale : scaleMode === 'fixed';
  const fixedMaxV = defaultMaxScale !== undefined ? defaultMaxScale : maxAmplitudeV;

  React.useEffect(() => {
    setMaxDraft(String(fixedMaxV));
  }, [fixedMaxV]);

  const commitMaxV = (raw: string) => {
    const parsed = Number(raw.trim());
    if (!Number.isFinite(parsed) || parsed < 0.5) {
      setMaxDraft(String(fixedMaxV));
      return;
    }
    const clamped = Math.max(0.5, Math.min(200, parsed));
    setMaxAmplitudeV(clamped);
    setMaxDraft(String(clamped));
  };

  const viewSlice = useMemo(() => {
    const total = signal.samples.length;
    const count = Math.max(32, Math.round(total * zoomFactor));
    const maxStart = Math.max(0, total - count);
    const start = Math.min(maxStart, Math.round(panRatio * maxStart));
    const end = Math.min(total, start + count);
    return { start, end };
  }, [signal.samples.length, zoomFactor, panRatio]);

  const stats = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    let sumSq = 0;
    const { start, end } = viewSlice;
    for (let i = start; i < end; i++) {
      const v = signal.samples[i];
      if (v < min) min = v;
      if (v > max) max = v;
      sumSq += v * v;
      if (showRef && signal.referenceSamples) {
        const rv = signal.referenceSamples[i];
        if (rv < min) min = rv;
        if (rv > max) max = rv;
      }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      min = -1;
      max = 1;
    }
    const peak = Math.max(Math.abs(min), Math.abs(max));
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));

    if (lockScale) {
      const lim = Math.max(0.5, fixedMaxV);
      return { yMin: -lim, yMax: lim, peak, rms };
    }

    const span = Math.max(0.2, max - min);
    const pad = span * 0.14;
    return { yMin: min - pad, yMax: max + pad, peak, rms };
  }, [signal, viewSlice, showRef, lockScale, fixedMaxV]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(hideScaleToolbar ? 180 : 240, Math.round(rect.width));
    const h = Math.max(hideScaleToolbar ? 88 : 140, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const padL = 48;
    const padR = 14;
    const padT = 12;
    const padB = 26;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    // Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Grid
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    const yTicks = 4;
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= yTicks; i++) {
      const frac = i / yTicks;
      const y = padT + frac * plotH;
      const val = stats.yMax - frac * (stats.yMax - stats.yMin);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(2), padL - 6, y);
    }

    // Zero axis line
    if (stats.yMin < 0 && stats.yMax > 0) {
      const zeroY = padT + ((stats.yMax - 0) / (stats.yMax - stats.yMin)) * plotH;
      ctx.strokeStyle = '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(padL, zeroY);
      ctx.lineTo(padL + plotW, zeroY);
      ctx.stroke();
    }

    const { start, end } = viewSlice;
    const tStartSec = signal.time[start] ?? 0;
    const tEndSec = signal.time[end - 1] ?? 1;
    const tStartMs = tStartSec * 1000;
    const tEndMs = tEndSec * 1000;

    ctx.textBaseline = 'top';
    const xTicks = w < 300 ? 3 : 5;
    for (let i = 0; i <= xTicks; i++) {
      const frac = i / xTicks;
      const x = padL + frac * plotW;
      const tVal = tStartMs + frac * (tEndMs - tStartMs);
      ctx.strokeStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.textAlign = i === 0 ? 'left' : i === xTicks ? 'right' : 'center';
      ctx.fillText(`${tVal.toFixed(1)}ms`, x, padT + plotH + 6);
    }

    const mapY = (v: number) =>
      Math.max(
        padT,
        Math.min(
          padT + plotH,
          padT + ((stats.yMax - v) / Math.max(1e-9, stats.yMax - stats.yMin)) * plotH
        )
      );

    // Optional reference trace (envelope or original m(t))
    if (showRef && signal.referenceSamples) {
      ctx.save();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (let i = start; i < end; i++) {
        const x = padL + ((i - start) / Math.max(1, end - start - 1)) * plotW;
        const y = mapY(signal.referenceSamples[i]);
        if (i === start) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Primary signal waveform
    ctx.strokeStyle =
      signal.metadata.domainHint === 'noise'
        ? '#dc2626'
        : signal.metadata.id === 'm_recovered' || signal.metadata.id === 'y_dest'
          ? '#059669'
          : '#0284c7';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    for (let i = start; i < end; i++) {
      const x = padL + ((i - start) / Math.max(1, end - start - 1)) * plotW;
      const y = mapY(signal.samples[i]);
      if (i === start) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Sampling instant marker dots if present
    if (signal.samplingInfo?.sampledInstants?.length) {
      const zeroY = mapY(0);
      ctx.fillStyle = '#0f766e';
      ctx.strokeStyle = 'rgba(15, 118, 110, 0.45)';
      ctx.lineWidth = 1;
      for (const idx of signal.samplingInfo.sampledInstants) {
        if (idx < start || idx >= end) continue;
        const x = padL + ((idx - start) / Math.max(1, end - start - 1)) * plotW;
        const y = mapY(signal.samples[idx]);
        ctx.beginPath();
        ctx.moveTo(x, zeroY);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Playback cursor line (audio/video sync)
    if (playbackTimeSec !== null && playbackTimeSec >= tStartSec && playbackTimeSec <= tEndSec) {
      const frac = (playbackTimeSec - tStartSec) / Math.max(1e-9, tEndSec - tStartSec);
      const cx = padL + frac * plotW;
      ctx.save();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, padT + plotH);
      ctx.stroke();
      ctx.restore();
    }

    // Border around plot
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);
  }, [signal, viewSlice, stats, showRef, playbackTimeSec, hideScaleToolbar]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padL = 48;
    const padR = 14;
    const plotW = rect.width - padL - padR;
    if (x < padL || x > padL + plotW) {
      setHoverInfo(null);
      return;
    }
    const frac = (x - padL) / plotW;
    const idx = Math.min(
      viewSlice.end - 1,
      Math.max(viewSlice.start, Math.round(viewSlice.start + frac * (viewSlice.end - viewSlice.start - 1)))
    );
    setHoverInfo({
      tMs: signal.time[idx] * 1000,
      val: signal.samples[idx],
      refVal: showRef && signal.referenceSamples ? signal.referenceSamples[idx] : undefined,
    });
  };

  return (
    <div className="flex flex-col gap-1.5">
      {/* Always-visible Fixed/Auto scale and editable Maximum Amplitude bar (hidden in tiny preview cards) */}
      {!hideScaleToolbar && (
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="lock-scale-toggle"
            onClick={() => setScaleMode(lockScale ? 'auto' : 'fixed')}
            title={
              lockScale
                ? 'Time-domain vertical axis is locked (Fixed Scale). Click for Auto Scale.'
                : 'Time-domain vertical axis is Auto Scaled. Click to lock Fixed Scale.'
            }
            className={`px-2 py-0.5 rounded border text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
              lockScale
                ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458]'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {lockScale ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            <span>{lockScale ? 'Fixed' : 'Auto'}</span>
          </button>

          {lockScale && (
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 whitespace-nowrap">
              <span className="font-medium text-slate-700">Max:</span>
              <span className="font-mono text-slate-400">±</span>
              <input
                type="number"
                data-testid="time-domain-max-amp-input"
                min={0.5}
                max={200}
                step={0.5}
                value={maxDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setMaxDraft(raw);
                  const parsed = Number(raw);
                  if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 200) {
                    setMaxAmplitudeV(parsed);
                  }
                }}
                onBlur={() => commitMaxV(maxDraft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitMaxV(maxDraft);
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
                aria-label="Maximum Amplitude for fixed time-domain vertical scale"
                className="w-14 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-right text-[11px] font-mono font-semibold text-[#163458]"
              />
              <span className="font-mono text-slate-500">{signal.metadata.units}</span>
            </label>
          )}
        </div>

        {!compact ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-slate-700">
              Vpk: {stats.peak.toFixed(2)} {signal.metadata.units}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-700">
              Vrms: {stats.rms.toFixed(2)} {signal.metadata.units}
            </span>
            {hoverInfo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-medium text-[#1d5bbf]">
                  t={hoverInfo.tMs.toFixed(2)} ms, v={hoverInfo.val.toFixed(3)} {signal.metadata.units}
                  {hoverInfo.refVal !== undefined ? ` (ref=${hoverInfo.refVal.toFixed(3)})` : ''}
                </span>
              </>
            )}
          </div>
        ) : (
          <span className="font-mono text-[10px] text-slate-500 tabular-nums">
            Vpk {stats.peak.toFixed(2)} {signal.metadata.units}
          </span>
        )}
      </div>
      )}

      {!compact && (
        <div className="flex flex-wrap items-center justify-end gap-1.5 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-1.5">

            {signal.referenceSamples && (
              <button
                type="button"
                onClick={() => setShowRef((v) => !v)}
                className={`px-2 py-0.5 rounded border text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                  showRef
                    ? 'border-orange-300 bg-orange-50 text-orange-800'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {showRef ? 'Hide Ref' : 'Show Ref'}
              </button>
            )}

            {[
              { label: '10%', val: 0.1 },
              { label: '25%', val: 0.25 },
              { label: '50%', val: 0.5 },
              { label: '100%', val: 1.0 },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setZoomFactor(opt.val)}
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono transition-colors ${
                  Math.abs(zoomFactor - opt.val) < 0.01
                    ? 'bg-[#163458] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                if (canvasRef.current) {
                  exportCanvasAsPng(canvasRef.current, `${signal.metadata.id}_waveform.png`, {
                    title: signal.metadata.label,
                    subtitle: `fs=${signal.fs} Hz | Vpk=${stats.peak.toFixed(2)} ${signal.metadata.units} | Vrms=${stats.rms.toFixed(2)} ${signal.metadata.units}`,
                    equation: signal.metadata.equation,
                    units: signal.metadata.units,
                  });
                }
              }}
              title="Download waveform PNG"
              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
            >
              <Download className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => exportSignalAsCsv(signal, `${signal.metadata.id}_data.csv`)}
              title="Download waveform CSV"
              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
            >
              <FileSpreadsheet className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      <div className={`relative w-full ${heightClass}`}>
        <canvas
          ref={canvasRef}
          data-testid="time-domain-canvas"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverInfo(null)}
          className="w-full h-full cursor-crosshair block"
        />
      </div>

      {!compact && zoomFactor < 0.99 && (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <label htmlFor="time-pan-slider" className="whitespace-nowrap">
            Time Pan
          </label>
          <input
            id="time-pan-slider"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={panRatio}
            onChange={(e) => setPanRatio(parseFloat(e.target.value))}
            className="w-full"
          />
          <span className="font-mono w-16 text-right">{(panRatio * 100).toFixed(0)}%</span>
        </div>
      )}
    </div>
  );
};

