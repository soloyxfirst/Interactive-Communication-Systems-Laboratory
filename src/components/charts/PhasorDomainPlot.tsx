import React, { useEffect, useMemo, useRef, useState } from 'react';
import { analyzePhasors } from '../../dsp/phasor';
import type { SignalData } from '../../dsp/types';

interface PhasorDomainPlotProps {
  signal: SignalData;
  heightClass?: string;
  compact?: boolean;
  showIQAxes?: boolean;
}

const PHASOR_COLORS = ['#1d4ed8', '#0284c7', '#059669', '#7c3aed', '#e11d48', '#0d9488', '#d97706'];

export const PhasorDomainPlot: React.FC<PhasorDomainPlotProps> = ({
  signal,
  heightClass = 'h-56',
  compact = false,
  showIQAxes = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rotating, setRotating] = useState<boolean>(false);
  const [timeMs, setTimeMs] = useState<number>(0);

  const analysis = useMemo(() => analyzePhasors(signal), [signal]);

  useEffect(() => {
    if (!rotating) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setTimeMs((prev) => (prev + dt * 6) % 100);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [rotating]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(180, Math.round(rect.width));
    const h = Math.max(150, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) * 0.34;

    // Concentric compass polar rings matching Pages 1-4
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    for (const rFrac of [0.33, 0.66, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * rFrac, 0, 2 * Math.PI);
      ctx.stroke();
    }

    // Crosshairs + optional diagonal lines
    ctx.strokeStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // Subtle 45 deg diagonal spokes like PDF compass rose
    ctx.strokeStyle = '#e2e8f0';
    for (const deg of [45, 135]) {
      const rad = (deg * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx - radius * Math.cos(rad), cy - radius * Math.sin(rad));
      ctx.lineTo(cx + radius * Math.cos(rad), cy + radius * Math.sin(rad));
      ctx.stroke();
    }

    // N / E / S / W Compass Labels matching Pages 1-4
    ctx.font = '600 11px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = '#334155';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('N', cx, Math.max(14, cy - radius - 4));
    ctx.textBaseline = 'top';
    ctx.fillText('S', cx, Math.min(h - 14, cy + radius + 5));
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('E', Math.min(w - 14, cx + radius + 6), cy);
    ctx.textAlign = 'right';
    ctx.fillText('W', Math.max(14, cx - radius - 6), cy);

    if (showIQAxes) {
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#163458';
      ctx.textAlign = 'left';
      ctx.fillText('I', cx + radius * 0.48, cy - radius * 0.56);
      ctx.fillText('Q', cx + radius * 0.14, cy - radius * 0.3);
    }

    if (analysis.components.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = '11px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No coherent sinusoidal phasor', cx, cy - 6);
      return;
    }

    const maxMag = Math.max(1e-6, ...analysis.components.map((c) => c.magnitude));
    const tSec = timeMs / 1000;

    if (analysis.applicability === 'iq-constellation') {
      analysis.components.forEach((pt, idx) => {
        const px = cx + (pt.real / maxMag) * radius * 0.85;
        const py = cy - (pt.imag / maxMag) * radius * 0.85;
        ctx.fillStyle = PHASOR_COLORS[idx % PHASOR_COLORS.length];
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, 2 * Math.PI);
        ctx.fill();
        if (pt.label) {
          ctx.font = '10px "IBM Plex Mono", monospace';
          ctx.fillStyle = '#334155';
          ctx.textAlign = 'center';
          ctx.fillText(pt.label, px, py - 9);
        }
      });
      return;
    }

    const refFreq = analysis.dominantFrequencyHz;
    analysis.components.slice(0, compact ? 3 : 6).forEach((comp, idx) => {
      const color = PHASOR_COLORS[idx % PHASOR_COLORS.length];
      const rotFreq =
        analysis.applicability === 'multi-tone-carrier' && refFreq > 40
          ? comp.frequencyHz - refFreq
          : comp.frequencyHz;
      const angle = comp.phaseRad + 2 * Math.PI * rotFreq * tSec;
      const rScaled = Math.max(0.28, comp.magnitude / maxMag) * radius * 0.88;
      const tipX = cx + rScaled * Math.cos(angle);
      const tipY = cy - rScaled * Math.sin(angle);

      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = idx === 0 ? 2.4 : 1.7;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      const headLen = 7;
      const theta = Math.atan2(tipY - cy, tipX - cx);
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - headLen * Math.cos(theta - Math.PI / 6), tipY - headLen * Math.sin(theta - Math.PI / 6));
      ctx.lineTo(tipX - headLen * Math.cos(theta + Math.PI / 6), tipY - headLen * Math.sin(theta + Math.PI / 6));
      ctx.closePath();
      ctx.fill();

      // Subtle θ angle arc for dominant phasor matching PDF
      if (idx === 0) {
        const normAngle = ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        if (normAngle > 0.08) {
          ctx.save();
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, radius * 0.28, -normAngle, 0);
          ctx.stroke();
          ctx.restore();
        }
        ctx.font = '600 10px "IBM Plex Sans", sans-serif';
        ctx.fillStyle = '#334155';
        ctx.textAlign = 'left';
        ctx.fillText('θ', cx + radius * 0.31, cy - 8);
      }
    });
  }, [analysis, timeMs, compact, showIQAxes]);

  if (compact) {
    return (
      <div className="flex flex-col gap-1.5">
        <div className={`relative w-full ${heightClass}`}>
          <canvas
            ref={canvasRef}
            data-testid="phasor-domain-canvas"
            className="w-full h-full block"
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
          <span className="truncate font-mono">
            {analysis.components[0]
              ? `|V|=${analysis.components[0].magnitude.toFixed(2)}, θ=${analysis.components[0].phaseDeg.toFixed(0)}°`
              : 'Broadband'}
          </span>
          {analysis.applicability !== 'iq-constellation' && analysis.components.length > 0 && (
            <button
              type="button"
              onClick={() => setRotating((r) => !r)}
              className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-[11px] font-medium text-[#163458] hover:bg-slate-100"
            >
              {rotating ? 'Pause' : 'Rotate'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-700">
          {analysis.applicability === 'single-tone' && 'Single-Tone Phasor'}
          {analysis.applicability === 'multi-tone-carrier' && 'Composite Sideband Phasors'}
          {analysis.applicability === 'iq-constellation' && 'I/Q Symbol Constellation'}
          {analysis.applicability === 'broadband-non-sinusoidal' && 'Broadband / Non-Sinusoidal Notice'}
        </span>

        {analysis.applicability !== 'iq-constellation' && analysis.components.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRotating((r) => !r)}
              className={`px-2.5 py-0.5 rounded text-xs font-medium transition-colors ${
                rotating
                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {rotating ? 'Pause Rotation' : 'Rotate Phasor'}
            </button>
            <input
              aria-label="Phasor time angle"
              type="range"
              min={0}
              max={100}
              step={0.5}
              value={timeMs}
              onChange={(e) => {
                setRotating(false);
                setTimeMs(parseFloat(e.target.value));
              }}
              className="w-20"
            />
          </div>
        )}
      </div>

      {analysis.applicability === 'broadband-non-sinusoidal' && (
        <div className="px-3 py-2 rounded border border-amber-200 bg-amber-50 text-xs text-amber-900">
          {analysis.explanation}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
        <div className={`sm:col-span-6 relative w-full ${heightClass}`}>
          <canvas
            ref={canvasRef}
            data-testid="phasor-domain-canvas"
            className="w-full h-full block"
          />
        </div>

        <div className="sm:col-span-6 text-xs space-y-2">
          <p className="text-slate-600 leading-relaxed">{analysis.explanation}</p>
          {analysis.components.length > 0 && (
            <div className="max-h-36 overflow-y-auto border border-slate-200 rounded">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-2 py-1">Comp</th>
                    <th className="px-2 py-1">|V|</th>
                    <th className="px-2 py-1">∠°</th>
                    <th className="px-2 py-1">Re + jIm</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.components.slice(0, 6).map((c, idx) => (
                    <tr key={`${c.label}-${idx}`} className="border-b border-slate-100 last:border-0">
                      <td className="px-2 py-1 text-slate-800">{c.label}</td>
                      <td className="px-2 py-1">{c.magnitude.toFixed(2)}</td>
                      <td className="px-2 py-1">{c.phaseDeg.toFixed(1)}°</td>
                      <td className="px-2 py-1 text-slate-600">
                        {c.real.toFixed(2)}
                        {c.imag >= 0 ? '+' : ''}
                        {c.imag.toFixed(2)}j
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
