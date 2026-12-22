import React, { useEffect, useRef } from 'react';

interface BinarySequenceStripProps {
  txBits: number[];
  rxBits?: number[];
  title?: string;
  ber?: number;
  ser?: number;
}

export const BinarySequenceStrip: React.FC<BinarySequenceStripProps> = ({
  txBits,
  rxBits,
  title = 'Binary Sequence',
  ber,
  ser,
}) => {
  const shown = txBits.slice(0, 32);
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[#163458]">{title} ({txBits.length} bits)</span>
        <div className="flex items-center gap-3 font-mono text-[11px]">
          {ber !== undefined && (
            <span className={ber === 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
              BER: {(ber * 100).toFixed(2)}%
            </span>
          )}
          {ser !== undefined && (
            <span className="text-slate-600">SER: {(ser * 100).toFixed(2)}%</span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-1 font-mono text-[11px]">
        {shown.map((bit, idx) => {
          const rx = rxBits?.[idx];
          const isErr = rx !== undefined && rx !== bit;
          return (
            <div
              key={idx}
              className={`w-6 h-7 rounded border flex flex-col items-center justify-center leading-none ${
                isErr
                  ? 'border-rose-400 bg-rose-100 text-rose-800 font-bold'
                  : bit === 1
                    ? 'border-[#1d5bbf]/50 bg-[#eef5ff] text-[#163458] font-semibold'
                    : 'border-slate-300 bg-white text-slate-500'
              }`}
              title={rx !== undefined ? `Bit ${idx}: TX=${bit}, RX=${rx}` : `Bit ${idx}: ${bit}`}
            >
              <span>{rx ?? bit}</span>
            </div>
          );
        })}
        {txBits.length > 32 && (
          <span className="text-[11px] text-slate-500 self-center ml-1">+{txBits.length - 32} more</span>
        )}
      </div>
    </div>
  );
};

interface ConstellationPlotProps {
  points: Array<{ i: number; q: number; symbol?: string; idealI?: number; idealQ?: number }>;
  heightClass?: string;
}

export const ConstellationPlot: React.FC<ConstellationPlotProps> = ({
  points,
  heightClass = 'h-48',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width));
    const h = Math.max(160, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    let maxCoord = 1.2;
    for (const p of points) {
      maxCoord = Math.max(maxCoord, Math.abs(p.i), Math.abs(p.q), Math.abs(p.idealI ?? 0), Math.abs(p.idealQ ?? 0));
    }
    const scale = maxCoord * 1.25;
    const cx = w / 2;
    const cy = h / 2;
    const half = Math.min(w, h) * 0.4;

    // Grid & axes
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - half, cy - half, half * 2, half * 2);
    ctx.strokeStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(cx - half - 8, cy);
    ctx.lineTo(cx + half + 8, cy);
    ctx.moveTo(cx, cy - half - 8);
    ctx.lineTo(cx, cy + half + 8);
    ctx.stroke();

    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'right';
    ctx.fillText('I (In-Phase)', cx + half + 4, cy + 12);
    ctx.textAlign = 'left';
    ctx.fillText('Q', cx + 5, cy - half + 8);

    // Ideal reference crosses
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 1.5;
    for (const p of points) {
      if (p.idealI === undefined || p.idealQ === undefined) continue;
      const x = cx + (p.idealI / scale) * half;
      const y = cy - (p.idealQ / scale) * half;
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 4);
      ctx.lineTo(x + 4, y + 4);
      ctx.moveTo(x + 4, y - 4);
      ctx.lineTo(x - 4, y + 4);
      ctx.stroke();
    }

    // Received symbol dots
    ctx.fillStyle = '#1d5bbf';
    for (const p of points) {
      const x = cx + (p.i / scale) * half;
      const y = cy - (p.q / scale) * half;
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [points]);

  return (
    <div className={`w-full ${heightClass}`}>
      <canvas ref={canvasRef} data-testid="constellation-canvas" className="w-full h-full block" />
    </div>
  );
};

interface EyeDiagramPlotProps {
  traces: Float64Array[];
  heightClass?: string;
}

export const EyeDiagramPlot: React.FC<EyeDiagramPlotProps> = ({ traces, heightClass = 'h-48' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width));
    const h = Math.max(150, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    let maxAbs = 0.5;
    for (const tr of traces) {
      for (let i = 0; i < tr.length; i++) maxAbs = Math.max(maxAbs, Math.abs(tr[i]));
    }
    const yLim = maxAbs * 1.15;
    const padL = 38;
    const padR = 12;
    const padT = 10;
    const padB = 22;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    // Grid
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT + plotH / 2);
    ctx.lineTo(padL + plotW, padT + plotH / 2);
    ctx.moveTo(padL + plotW / 2, padT);
    ctx.lineTo(padL + plotW / 2, padT + plotH);
    ctx.stroke();

    // Eye traces
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.45)';
    ctx.lineWidth = 1.4;
    for (const tr of traces) {
      ctx.beginPath();
      for (let i = 0; i < tr.length; i++) {
        const x = padL + (i / Math.max(1, tr.length - 1)) * plotW;
        const y = padT + ((yLim - tr[i]) / (2 * yLim)) * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(padL, padT, plotW, plotH);

    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'left';
    ctx.fillText('0', padL, h - 7);
    ctx.textAlign = 'center';
    ctx.fillText('1 T_sym', padL + plotW / 2, h - 7);
    ctx.textAlign = 'right';
    ctx.fillText('2 T_sym', padL + plotW, h - 7);
    ctx.fillText(`+${yLim.toFixed(1)}`, padL - 5, padT + 8);
    ctx.fillText(`-${yLim.toFixed(1)}`, padL - 5, padT + plotH);
  }, [traces]);

  return (
    <div className={`w-full ${heightClass}`}>
      <canvas ref={canvasRef} data-testid="eye-diagram-canvas" className="w-full h-full block" />
    </div>
  );
};
