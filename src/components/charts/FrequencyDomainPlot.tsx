import React, { useMemo, useRef, useState } from 'react';
import { computeSpectrum } from '../../dsp/fft';
import type { SignalData, WindowFunctionType } from '../../dsp/types';

interface FrequencyDomainPlotProps {
  signal: SignalData;
  heightClass?: string;
  compact?: boolean;
}

export const FrequencyDomainPlot: React.FC<FrequencyDomainPlotProps> = ({
  signal,
  heightClass = 'h-60',
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fftSize, setFftSize] = useState<number>(2048);
  const [windowType, setWindowType] = useState<WindowFunctionType>('hann');
  const [scaleMode, setScaleMode] = useState<'linear' | 'db'>('linear');
  const [viewMode, setViewMode] = useState<'magnitude' | 'phase' | 'psd'>('magnitude');
  const [maxFreqRatio, setMaxFreqRatio] = useState<number>(0.25); // up to 512 Hz default at 4096 Hz fs
  const [hoverBin, setHoverBin] = useState<{ freq: number; val: number; phaseDeg: number } | null>(null);

  const spectrum = useMemo(
    () => computeSpectrum(signal, fftSize, windowType),
    [signal, fftSize, windowType]
  );

  // Automatically widen max freq if carrier is above default range
  const nyquist = signal.fs / 2;
  const effectiveMaxFreq = useMemo(() => {
    const minNeeded = signal.metadata.carrierFreqHz
      ? Math.min(nyquist, Math.max(signal.metadata.carrierFreqHz * 1.8, 400))
      : 400;
    return Math.max(minNeeded, nyquist * maxFreqRatio);
  }, [nyquist, maxFreqRatio, signal.metadata.carrierFreqHz]);

  const maxBinIndex = useMemo(() => {
    const df = signal.fs / fftSize;
    return Math.min(spectrum.frequencies.length - 1, Math.max(8, Math.ceil(effectiveMaxFreq / df)));
  }, [signal.fs, fftSize, effectiveMaxFreq, spectrum.frequencies.length]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(140, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const padL = 48;
    const padR = 14;
    const padT = 14;
    const padB = 26;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Determine y range
    let yMin = 0;
    let yMax = 1;
    if (viewMode === 'phase') {
      yMin = -180;
      yMax = 180;
    } else if (scaleMode === 'db' || viewMode === 'psd') {
      yMin = -80;
      yMax = 20;
      let localMax = -80;
      for (let k = 0; k <= maxBinIndex; k++) {
        const v =
          viewMode === 'psd'
            ? 10 * Math.log10(Math.max(spectrum.psd[k], 1e-10))
            : spectrum.magnitudesDb[k];
        if (v > localMax) localMax = v;
      }
      yMax = Math.ceil(localMax / 10) * 10 + 5;
      yMin = yMax - 90;
    } else {
      let localMax = 0.1;
      for (let k = 0; k <= maxBinIndex; k++) {
        if (spectrum.magnitudesLinear[k] > localMax) localMax = spectrum.magnitudesLinear[k];
      }
      yMax = localMax * 1.15;
    }

    // Horizontal grid
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= 4; i++) {
      const frac = i / 4;
      const y = padT + frac * plotH;
      const val = yMax - frac * (yMax - yMin);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillText(viewMode === 'phase' ? `${val.toFixed(0)}°` : val.toFixed(1), padL - 6, y);
    }

    // Vertical freq ticks
    ctx.textBaseline = 'top';
    const xTicks = plotW < 230 ? 3 : 5;
    for (let i = 0; i <= xTicks; i++) {
      const frac = i / xTicks;
      const x = padL + frac * plotW;
      const fVal = frac * spectrum.frequencies[maxBinIndex];
      ctx.strokeStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.textAlign = i === 0 ? 'left' : i === xTicks ? 'right' : 'center';
      ctx.fillText(`${fVal.toFixed(0)}Hz`, x, padT + plotH + 6);
    }

    // Carrier frequency reference line if passband
    const fc = signal.metadata.carrierFreqHz;
    if (fc && fc <= spectrum.frequencies[maxBinIndex]) {
      const xFc = padL + (fc / Math.max(1, spectrum.frequencies[maxBinIndex])) * plotW;
      ctx.save();
      ctx.strokeStyle = '#f97316';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(xFc, padT);
      ctx.lineTo(xFc, padT + plotH);
      ctx.stroke();
      ctx.fillStyle = '#ea580c';
      ctx.textAlign = 'left';
      ctx.fillText(`f_c=${fc}Hz`, Math.min(xFc + 4, padL + plotW - 60), padT + 2);
      ctx.restore();
    }

    // Plot spectrum curve
    ctx.strokeStyle = viewMode === 'phase' ? '#7c3aed' : '#0284c7';
    ctx.lineWidth = 1.7;
    ctx.beginPath();

    for (let k = 0; k <= maxBinIndex; k++) {
      const x = padL + (k / Math.max(1, maxBinIndex)) * plotW;
      let val = 0;
      if (viewMode === 'phase') {
        val = (spectrum.phasesRad[k] * 180) / Math.PI;
      } else if (viewMode === 'psd') {
        val = 10 * Math.log10(Math.max(spectrum.psd[k], 1e-10));
      } else if (scaleMode === 'db') {
        val = spectrum.magnitudesDb[k];
      } else {
        val = spectrum.magnitudesLinear[k];
      }
      const clamped = Math.max(yMin, Math.min(yMax, val));
      const y = padT + ((yMax - clamped) / Math.max(1e-9, yMax - yMin)) * plotH;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Subtle fill under linear/dB magnitude
    if (viewMode !== 'phase') {
      ctx.lineTo(padL + plotW, padT + plotH);
      ctx.lineTo(padL, padT + plotH);
      ctx.closePath();
      ctx.fillStyle = 'rgba(2, 132, 199, 0.09)';
      ctx.fill();
    }

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);
  }, [spectrum, maxBinIndex, scaleMode, viewMode, signal.metadata.carrierFreqHz]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padL = 48;
    const padR = 14;
    const plotW = rect.width - padL - padR;
    if (x < padL || x > padL + plotW) {
      setHoverBin(null);
      return;
    }
    const frac = (x - padL) / plotW;
    const bin = Math.min(maxBinIndex, Math.max(0, Math.round(frac * maxBinIndex)));
    const val =
      viewMode === 'psd'
        ? 10 * Math.log10(Math.max(spectrum.psd[bin], 1e-10))
        : scaleMode === 'db'
          ? spectrum.magnitudesDb[bin]
          : spectrum.magnitudesLinear[bin];
    setHoverBin({
      freq: spectrum.frequencies[bin],
      val,
      phaseDeg: (spectrum.phasesRad[bin] * 180) / Math.PI,
    });
  };

  return (
    <div className="flex flex-col gap-1.5">
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span className="font-mono text-slate-700">
              Peak: {spectrum.peakFreqHz.toFixed(1)} Hz ({spectrum.peakMagnitude.toFixed(2)} {signal.metadata.units})
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-700">
              OBW: {spectrum.occupiedBandwidthHz.toFixed(1)} Hz
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-500">
              Δf={(signal.fs / fftSize).toFixed(1)} Hz
            </span>
            {hoverBin && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-medium text-[#1d5bbf]">
                  {hoverBin.freq.toFixed(1)} Hz: {hoverBin.val.toFixed(2)}
                  {viewMode === 'psd' ? ' dB/Hz' : scaleMode === 'db' ? ' dB' : ` ${signal.metadata.units}`}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Spectrum view mode"
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value as 'magnitude' | 'phase' | 'psd')}
              className="px-2 py-0.5 rounded border border-slate-200 bg-white text-xs text-slate-700"
            >
              <option value="magnitude">Magnitude</option>
              <option value="phase">Phase</option>
              <option value="psd">PSD</option>
            </select>

            <select
              aria-label="Magnitude scale"
              value={scaleMode}
              onChange={(e) => setScaleMode(e.target.value as 'linear' | 'db')}
              disabled={viewMode !== 'magnitude'}
              className="px-2 py-0.5 rounded border border-slate-200 bg-white text-xs text-slate-700 disabled:opacity-50"
            >
              <option value="linear">Linear</option>
              <option value="db">Log (dB)</option>
            </select>

            <select
              aria-label="FFT window function"
              value={windowType}
              onChange={(e) => setWindowType(e.target.value as WindowFunctionType)}
              className="px-2 py-0.5 rounded border border-slate-200 bg-white text-xs text-slate-700"
            >
              <option value="hann">Hann</option>
              <option value="hamming">Hamming</option>
              <option value="blackman">Blackman</option>
              <option value="rectangular">Rect</option>
            </select>

            <select
              aria-label="FFT size"
              value={fftSize}
              onChange={(e) => setFftSize(Number(e.target.value))}
              className="px-2 py-0.5 rounded border border-slate-200 bg-white text-xs font-mono text-slate-700"
            >
              <option value={512}>512</option>
              <option value={1024}>1024</option>
              <option value={2048}>2048</option>
            </select>

            <select
              aria-label="Frequency span"
              value={maxFreqRatio}
              onChange={(e) => setMaxFreqRatio(Number(e.target.value))}
              className="px-2 py-0.5 rounded border border-slate-200 bg-white text-xs font-mono text-slate-700"
            >
              <option value={0.15}>Span Low</option>
              <option value={0.25}>Span Med</option>
              <option value={0.5}>Span Wide</option>
              <option value={1.0}>Full Nyquist</option>
            </select>
          </div>
        </div>
      )}

      <div className={`relative w-full ${heightClass}`}>
        <canvas
          ref={canvasRef}
          data-testid="frequency-domain-canvas"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverBin(null)}
          className="w-full h-full cursor-crosshair block"
        />
      </div>
    </div>
  );
};
