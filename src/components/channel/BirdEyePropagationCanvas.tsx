import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeBirdEyeHeatmapGrid,
  getObjectPolygon,
  type BirdEyeSceneState,
  type EnvObject2D,
  type WirelessEnvResult,
} from '../../dsp/wirelessEnvEngine';

export interface PropagationCanvasAnimProps {
  isPlaying: boolean;
  speed: number;
  resetToken: number;
  stepToken: number;
}

interface BirdEyePropagationCanvasProps {
  scene: BirdEyeSceneState;
  envResult: WirelessEnvResult;
  txPowerDbm: number;
  txGainDbi: number;
  rxGainDbi: number;
  carrierFreqMHz: number;
  selectedObjectId: string | null;
  anim: PropagationCanvasAnimProps;
  svgRef?: React.RefObject<SVGSVGElement | null>;
  onSelectObject: (id: string | null) => void;
  onMoveTx: (x: number, y: number) => void;
  onMoveRx: (x: number, y: number) => void;
  onUpdateObject: (id: string, patch: Partial<EnvObject2D>) => void;
}

const VB_W = 900;
const VB_H = 510;
const PAD_L = 44;
const PAD_R = 76;
const PAD_T = 36;
const PAD_B = 34;
const PLOT_W = VB_W - PAD_L - PAD_R;
const PLOT_H = VB_H - PAD_T - PAD_B;

// Maps normalized strength t in [0..1] to RGB matching the PDF cyan -> slate-blue -> crimson colorbar
function strengthToRgb(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  if (x >= 0.68) {
    // High: cyan (#38bdf8 / #67e8f9) to teal (#0e7490)
    const u = (x - 0.68) / 0.32;
    return [
      Math.round(14 + (115 - 14) * u),
      Math.round(135 + (235 - 135) * u),
      Math.round(170 + (248 - 170) * u),
    ];
  }
  if (x >= 0.35) {
    // Mid: slate navy (#1e3a5f) to teal (#0e7490)
    const u = (x - 0.35) / 0.33;
    return [
      Math.round(30 + (14 - 30) * u),
      Math.round(58 + (135 - 58) * u),
      Math.round(95 + (170 - 95) * u),
    ];
  }
  // Low: crimson (#881337) to slate navy (#1e3a5f)
  const u = x / 0.35;
  return [
    Math.round(142 + (30 - 142) * u),
    Math.round(28 + (58 - 28) * u),
    Math.round(62 + (95 - 62) * u),
  ];
}

export const BirdEyePropagationCanvas: React.FC<BirdEyePropagationCanvasProps> = ({
  scene,
  envResult,
  txPowerDbm,
  txGainDbi,
  rxGainDbi,
  carrierFreqMHz,
  selectedObjectId,
  anim,
  svgRef,
  onSelectObject,
  onMoveTx,
  onMoveRx,
  onUpdateObject,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const heatCanvasRef = useRef<HTMLCanvasElement>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef(0);
  const animStateRef = useRef(anim);
  const sceneRef = useRef(scene);
  const resultRef = useRef(envResult);

  animStateRef.current = anim;
  sceneRef.current = scene;
  resultRef.current = envResult;

  const [dragState, setDragState] = useState<{
    mode: 'tx' | 'rx' | 'move-obj' | 'rotate-obj' | 'resize-obj';
    objectId?: string;
    startPointerX: number;
    startPointerY: number;
    origX: number;
    origY: number;
    origW?: number;
    origH?: number;
    origRot?: number;
  } | null>(null);

  const sx = (wx: number) => PAD_L + (wx / scene.worldWidthM) * PLOT_W;
  const sy = (wy: number) => PAD_T + (wy / scene.worldHeightM) * PLOT_H;
  const invX = (px: number) => ((px - PAD_L) / PLOT_W) * scene.worldWidthM;
  const invY = (py: number) => ((py - PAD_T) / PLOT_H) * scene.worldHeightM;

  // Compute heatmap only when geometry or RF parameters change (NOT per animation frame!)
  const heatmap = useMemo(
    () =>
      computeBirdEyeHeatmapGrid(scene, {
        txPowerDbm,
        txGainDbi,
        rxGainDbi,
        carrierFreqMHz,
      }),
    [scene, txPowerDbm, txGainDbi, rxGainDbi, carrierFreqMHz]
  );

  useEffect(() => {
    const canvas = heatCanvasRef.current;
    if (!canvas) return;
    canvas.width = heatmap.cols;
    canvas.height = heatmap.rows;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(heatmap.cols, heatmap.rows);
    const span = Math.max(12, Math.min(48, heatmap.maxDbm - heatmap.minDbm));
    const floor = heatmap.maxDbm - span;

    for (let i = 0; i < heatmap.valuesDbm.length; i++) {
      const t = (heatmap.valuesDbm[i] - floor) / span;
      const [r, g, b] = strengthToRgb(t);
      const off = i * 4;
      img.data[off] = r;
      img.data[off + 1] = g;
      img.data[off + 2] = b;
      // Gentle translucent overlay so technical grid and crisp rays stand out clearly
      img.data[off + 3] = Math.round(48 + (1 - Math.max(0, Math.min(1, t))) * 36);
    }
    ctx.putImageData(img, 0, 0);
  }, [heatmap]);

  // Ref-driven animation loop (~30fps max, zero React setState per frame!)
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastDraw = 0;

    const drawFrame = (ts: number) => {
      rafId = requestAnimationFrame(drawFrame);
      const a = animStateRef.current;
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;

      if (a.isPlaying) {
        phaseRef.current += dt * 1.15 * a.speed;
      }
      if (ts - lastDraw < 32 && a.isPlaying) return;
      lastDraw = ts;

      const canvas = waveCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, VB_W, VB_H);
      const sc = sceneRef.current;
      const res = resultRef.current;
      const mapX = (wx: number) => PAD_L + (wx / sc.worldWidthM) * PLOT_W;
      const mapY = (wy: number) => PAD_T + (wy / sc.worldHeightM) * PLOT_H;

      // Clip to interior field plot
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD_L, PAD_T, PLOT_W, PLOT_H);
      ctx.clip();

      // Draw emitted wavefront arcs originating from Tx (attenuated by blocking polygons)
      const txPx = mapX(sc.tx.x);
      const txPy = mapY(sc.tx.y);
      const waveCount = 7;
      const maxRadius = PLOT_W * 0.44;
      const spacing = maxRadius / waveCount;
      const phaseOffset = (phaseRef.current % 1) * spacing;

      // Exclude blocking object regions from primary wavefronts to visually show blockage
      const blockers = sc.objects.filter((o) => o.kind === 'blocking');

      ctx.save();
      if (res.shadowZones.length > 0) {
        ctx.beginPath();
        ctx.rect(PAD_L, PAD_T, PLOT_W, PLOT_H);
        for (const sz of res.shadowZones) {
          if (sz.points.length >= 3) {
            ctx.moveTo(mapX(sz.points[0].x), mapY(sz.points[0].y));
            for (let i = 1; i < sz.points.length; i++) {
              ctx.lineTo(mapX(sz.points[i].x), mapY(sz.points[i].y));
            }
            ctx.closePath();
          }
        }
        ctx.clip('evenodd');
      }

      for (let i = 0; i < waveCount; i++) {
        const radius = i * spacing + phaseOffset;
        if (radius < 12) continue;
        const alpha = Math.max(0.06, 0.58 * (1 - radius / (maxRadius + 30)));
        const grad = ctx.createRadialGradient(txPx, txPy, Math.max(1, radius - 14), txPx, txPy, radius + 3);
        grad.addColorStop(0, `rgba(14, 165, 233, 0)`);
        grad.addColorStop(0.65, `rgba(14, 116, 144, ${alpha.toFixed(3)})`);
        grad.addColorStop(0.85, `rgba(34, 211, 238, ${(alpha * 0.9).toFixed(3)})`);
        grad.addColorStop(1, `rgba(14, 116, 144, 0)`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(txPx, txPy, radius, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
      }
      ctx.restore();

      // Secondary diffracted attenuated ripples inside shadow zones
      if (sc.enableDiffraction && blockers.length > 0 && res.shadowZones.length > 0) {
        const blk = blockers[0];
        const bx = mapX(blk.x + blk.width * 0.45);
        const by = mapY(blk.y);
        for (let i = 0; i < 4; i++) {
          const r = 18 + ((i * 28 + phaseRef.current * 40) % 120);
          const alpha = Math.max(0.04, 0.22 * (1 - r / 135));
          ctx.strokeStyle = `rgba(30, 64, 115, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(bx, by, r, -Math.PI * 0.28, Math.PI * 0.28);
          ctx.stroke();
        }
      }

      // Animated wave-crest pulses traveling along each computed physical path
      const pulseT = (phaseRef.current * 0.48) % 1;
      for (const p of res.paths) {
        if (p.points.length < 2) continue;
        // Total SVG length
        let totalLen = 0;
        const segLens: number[] = [];
        for (let i = 1; i < p.points.length; i++) {
          const len = Math.hypot(mapX(p.points[i].x) - mapX(p.points[i - 1].x), mapY(p.points[i].y) - mapY(p.points[i - 1].y));
          segLens.push(len);
          totalLen += len;
        }
        if (totalLen < 2) continue;

        const targetDist = pulseT * totalLen;
        let acc = 0;
        let px = mapX(p.points[0].x);
        let py = mapY(p.points[0].y);
        for (let i = 0; i < segLens.length; i++) {
          if (acc + segLens[i] >= targetDist) {
            const frac = (targetDist - acc) / Math.max(1e-6, segLens[i]);
            px = mapX(p.points[i].x) + (mapX(p.points[i + 1].x) - mapX(p.points[i].x)) * frac;
            py = mapY(p.points[i].y) + (mapY(p.points[i + 1].y) - mapY(p.points[i].y)) * frac;
            break;
          }
          acc += segLens[i];
        }

        const color =
          p.kind === 'direct'
            ? '#0284c7'
            : p.kind === 'reflected'
              ? '#06b6d4'
              : p.kind === 'diffracted'
                ? '#0f766e'
                : '#be123c';
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px, py, p.kind === 'direct' ? 4.2 : 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      ctx.restore();
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Respond cleanly to explicit Reset / Step button triggers
  useEffect(() => {
    phaseRef.current = 0;
  }, [anim.resetToken]);

  useEffect(() => {
    if (anim.stepToken > 0) {
      phaseRef.current += 0.18;
    }
  }, [anim.stepToken]);

  const toSvgCoords = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * VB_W,
      y: ((clientY - rect.top) / rect.height) * VB_H,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    const wx = invX(pt.x);
    const wy = invY(pt.y);

    if (dragState.mode === 'tx') {
      onMoveTx(
        Math.max(4, Math.min(scene.worldWidthM - 4, wx)),
        Math.max(6, Math.min(scene.worldHeightM - 6, wy))
      );
      return;
    }
    if (dragState.mode === 'rx') {
      onMoveRx(
        Math.max(4, Math.min(scene.worldWidthM - 4, wx)),
        Math.max(6, Math.min(scene.worldHeightM - 6, wy))
      );
      return;
    }
    if (dragState.objectId) {
      const obj = scene.objects.find((o) => o.id === dragState.objectId);
      if (!obj) return;
      if (dragState.mode === 'move-obj') {
        const dx = invX(pt.x) - invX(dragState.startPointerX);
        const dy = invY(pt.y) - invY(dragState.startPointerY);
        onUpdateObject(obj.id, {
          x: Math.max(8, Math.min(scene.worldWidthM - 8, Number((dragState.origX + dx).toFixed(1)))),
          y: Math.max(6, Math.min(scene.worldHeightM - 6, Number((dragState.origY + dy).toFixed(1)))),
        });
      } else if (dragState.mode === 'rotate-obj') {
        const ang = (Math.atan2(wy - obj.y, wx - obj.x) * 180) / Math.PI + 90;
        const norm = ((ang + 180) % 360 + 360) % 360 - 180;
        onUpdateObject(obj.id, { rotationDeg: Math.round(norm) });
      } else if (dragState.mode === 'resize-obj') {
        const dx = Math.abs(wx - obj.x) * 2;
        const dy = Math.abs(wy - obj.y) * 2;
        onUpdateObject(obj.id, {
          width: Math.max(3, Math.min(40, Number(dx.toFixed(1)))),
          height: Math.max(3, Math.min(40, Number(dy.toFixed(1)))),
        });
      }
    }
  };

  const handlePointerUp = () => {
    setDragState(null);
  };

  // Grid ticks
  const gridXs = Array.from({ length: 11 }, (_, i) => (i * scene.worldWidthM) / 10);
  const gridYs = Array.from({ length: 7 }, (_, i) => (i * scene.worldHeightM) / 6);

  return (
    <div
      ref={containerRef}
      data-testid="birdeye-canvas-wrapper"
      className="relative w-full aspect-[900/510] bg-[#f8fbfe] border border-slate-300/90 rounded-xl overflow-hidden select-none touch-none"
    >
      {/* Offscreen-computed heatmap canvas positioned precisely over the plot box */}
      <canvas
        ref={heatCanvasRef}
        className="pointer-events-none absolute"
        style={{
          left: `${(PAD_L / VB_W) * 100}%`,
          top: `${(PAD_T / VB_H) * 100}%`,
          width: `${(PLOT_W / VB_W) * 100}%`,
          height: `${(PLOT_H / VB_H) * 100}%`,
          imageRendering: 'auto',
        }}
      />

      {/* Animated wavefront & pulse canvas (ref-driven, zero React re-renders) */}
      <canvas
        ref={waveCanvasRef}
        width={VB_W}
        height={VB_H}
        className="pointer-events-none absolute inset-0 w-full h-full"
      />

      {/* Crisp Interactive Engineering SVG Layer */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        className="absolute inset-0 w-full h-full"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) onSelectObject(null);
        }}
      >
        <defs>
          <linearGradient id="wp-colorbar-v" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#67e8f9" />
            <stop offset="32%" stopColor="#0e7490" />
            <stop offset="68%" stopColor="#1e3a5f" />
            <stop offset="100%" stopColor="#881337" />
          </linearGradient>
          <linearGradient id="wp-prism-l" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
          <linearGradient id="wp-prism-r" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#475569" />
            <stop offset="100%" stopColor="#1e293b" />
          </linearGradient>
          <linearGradient id="wp-wall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="50%" stopColor="#64748b" />
            <stop offset="100%" stopColor="#1e293b" />
          </linearGradient>
          <linearGradient id="wp-shadow" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="rgba(30, 58, 95, 0.34)" />
            <stop offset="100%" stopColor="rgba(30, 58, 95, 0.08)" />
          </linearGradient>
          <marker id="wp-arr-cyan" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#0284c7" />
          </marker>
          <marker id="wp-arr-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#0f766e" />
          </marker>
          <marker id="wp-arr-dark" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#1e3a5f" />
          </marker>
          <clipPath id="wp-plot-clip">
            <rect x={PAD_L} y={PAD_T} width={PLOT_W} height={PLOT_H} />
          </clipPath>
        </defs>

        {/* Title Header matching reference diagram */}
        <text x={PAD_L + PLOT_W * 0.5} y={19} textAnchor="middle" fontSize="13" fontWeight="800" fill="#13253b" letterSpacing="0.04em">
          PATH LOSS &amp; DIFFRACTION VISUALIZATION — BIRD&apos;S-EYE 2D VIEW
        </text>
        <text x={PAD_L + PLOT_W * 0.5} y={31} textAnchor="middle" fontSize="9.5" fill="#475569">
          {carrierFreqMHz.toFixed(1)} MHz · λ = {envResult.wavelengthM.toFixed(2)} m · Direct: {envResult.directStatus.toUpperCase()} · {envResult.paths.length} Active Paths
        </text>

        {/* Technical Engineering Grid */}
        <rect x={PAD_L} y={PAD_T} width={PLOT_W} height={PLOT_H} fill="none" stroke="#94a3b8" strokeWidth="1" />
        <g stroke="rgba(100,116,139,0.22)" strokeWidth="0.75">
          {gridXs.map((gx) => (
            <line key={`gx-${gx}`} x1={sx(gx)} y1={PAD_T} x2={sx(gx)} y2={PAD_T + PLOT_H} />
          ))}
          {gridYs.map((gy) => (
            <line key={`gy-${gy}`} x1={PAD_L} y1={sy(gy)} x2={PAD_L + PLOT_W} y2={sy(gy)} />
          ))}
        </g>

        {/* Axis labels (m) */}
        {gridXs.filter((_, i) => i % 2 === 0).map((gx) => (
          <text key={`lx-${gx}`} x={sx(gx)} y={PAD_T + PLOT_H + 14} textAnchor="middle" fontSize="9" fill="#475569">
            {gx.toFixed(0)} m
          </text>
        ))}
        {gridYs.filter((_, i) => i % 2 === 0).map((gy) => (
          <text key={`ly-${gy}`} x={PAD_L - 6} y={sy(gy) + 3} textAnchor="end" fontSize="9" fill="#475569">
            {gy.toFixed(0)}m
          </text>
        ))}

        <g clipPath="url(#wp-plot-clip)">
          {/* Shadow Zone polygons behind blocking objects */}
          {envResult.shadowZones.map((sz) => {
            const ptsStr = sz.points.map((p) => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
            const blk = scene.objects.find((o) => o.id === sz.objectId);
            const labelX = blk ? sx(Math.min(scene.worldWidthM - 18, blk.x + blk.width * 0.5 + 11)) : sx(72);
            const labelY = blk ? sy(blk.y) : sy(30);
            return (
              <g key={`sh-${sz.objectId}`}>
                <polygon points={ptsStr} fill="url(#wp-shadow)" stroke="rgba(30,58,95,0.2)" strokeDasharray="4 3" />
                <text x={labelX} y={labelY - 5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#1e3a5f">
                  Shadow Zone
                </text>
                <text x={labelX} y={labelY + 7} textAnchor="middle" fontSize="8" fill="#334155">
                  Attenuated / Path Loss
                </text>
              </g>
            );
          })}

          {/* Computed Propagation Rays */}
          {envResult.paths.map((p) => {
            if (p.points.length < 2) return null;
            const d = p.points
              .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${sx(pt.x).toFixed(1)} ${sy(pt.y).toFixed(1)}`)
              .join(' ');
            if (p.kind === 'direct') {
              return (
                <path
                  key={p.id}
                  d={d}
                  fill="none"
                  stroke="#0f3460"
                  strokeWidth="2.1"
                  markerEnd="url(#wp-arr-dark)"
                  opacity="0.88"
                />
              );
            }
            if (p.kind === 'penetrated') {
              return (
                <path
                  key={p.id}
                  d={d}
                  fill="none"
                  stroke="#9f1239"
                  strokeWidth="1.7"
                  strokeDasharray="6 4"
                  opacity="0.72"
                />
              );
            }
            if (p.kind === 'reflected') {
              return (
                <g key={p.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke="#0284c7"
                    strokeWidth="1.9"
                    markerMid="url(#wp-arr-cyan)"
                    markerEnd="url(#wp-arr-cyan)"
                    opacity="0.88"
                  />
                  {p.points.length === 3 && (
                    <circle
                      cx={sx(p.points[1].x)}
                      cy={sy(p.points[1].y)}
                      r="3.2"
                      fill="#22d3ee"
                      stroke="#0e7490"
                      strokeWidth="1.1"
                    />
                  )}
                </g>
              );
            }
            // Diffracted around edge
            return (
              <path
                key={p.id}
                d={d}
                fill="none"
                stroke="#0f766e"
                strokeWidth="2"
                strokeDasharray="7 3"
                markerEnd="url(#wp-arr-teal)"
                opacity="0.92"
              />
            );
          })}

          {/* Outer Reflective Boundary Walls with configurable Gaps */}
          {scene.boundaries.map((w) => {
            const wallY = sy(w.y1);
            const thick = 8;
            const xStart = sx(w.x1);
            const xEnd = sx(w.x2);
            const totalPx = xEnd - xStart;
            const isTop = w.y1 < scene.worldHeightM * 0.5;
            if (!w.hasGap) {
              return (
                <g key={w.id}>
                  <rect
                    x={xStart}
                    y={wallY - thick / 2}
                    width={totalPx}
                    height={thick}
                    fill="url(#wp-wall)"
                    stroke="#0f172a"
                    strokeWidth="0.9"
                    rx="1.5"
                  />
                </g>
              );
            }
            const g0 = xStart + w.gapStart * totalPx;
            const g1 = xStart + (w.gapStart + w.gapLength) * totalPx;
            return (
              <g key={w.id}>
                <rect x={xStart} y={wallY - thick / 2} width={Math.max(4, g0 - xStart)} height={thick} fill="url(#wp-wall)" stroke="#0f172a" strokeWidth="0.9" rx="1.5" />
                <rect x={g1} y={wallY - thick / 2} width={Math.max(4, xEnd - g1)} height={thick} fill="url(#wp-wall)" stroke="#0f172a" strokeWidth="0.9" rx="1.5" />
                {/* Gap opening label */}
                <text
                  x={(g0 + g1) * 0.5}
                  y={isTop ? wallY + 14 : wallY - 8}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="700"
                  fill="#1e293b"
                >
                  {isTop ? 'Top Hole / Gap' : 'Bottom Hole / Gap'}
                </text>
              </g>
            );
          })}

          {/* Interactive Reflective & Blocking Objects */}
          {scene.objects.map((obj) => {
            const poly = getObjectPolygon(obj);
            const ptsStr = poly.map((p) => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
            const isSelected = obj.id === selectedObjectId;
            const cx = sx(obj.x);
            const cy = sy(obj.y);
            const halfHPx = ((obj.height * 0.5) / scene.worldHeightM) * PLOT_H;
            const rotHandleX = cx + Math.sin((obj.rotationDeg * Math.PI) / 180) * (halfHPx + 20);
            const rotHandleY = cy - Math.cos((obj.rotationDeg * Math.PI) / 180) * (halfHPx + 20);
            const resizePt = poly[2]; // bottom-right vertex

            return (
              <g
                key={obj.id}
                className="cursor-move"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectObject(obj.id);
                  const pt = toSvgCoords(e.clientX, e.clientY);
                  setDragState({
                    mode: 'move-obj',
                    objectId: obj.id,
                    startPointerX: pt.x,
                    startPointerY: pt.y,
                    origX: obj.x,
                    origY: obj.y,
                  });
                }}
              >
                {obj.shape === 'diamond' && poly.length === 4 ? (
                  <>
                    {/* Faceted metallic prism matching reference PDF */}
                    <polygon
                      points={`${sx(poly[0].x)},${sy(poly[0].y)} ${cx},${cy} ${sx(poly[2].x)},${sy(poly[2].y)} ${sx(poly[3].x)},${sy(poly[3].y)}`}
                      fill="url(#wp-prism-l)"
                      stroke="#0f172a"
                      strokeWidth={isSelected ? 2 : 1.1}
                    />
                    <polygon
                      points={`${sx(poly[0].x)},${sy(poly[0].y)} ${sx(poly[1].x)},${sy(poly[1].y)} ${sx(poly[2].x)},${sy(poly[2].y)} ${cx},${cy}`}
                      fill="url(#wp-prism-r)"
                      stroke="#0f172a"
                      strokeWidth={isSelected ? 2 : 1.1}
                    />
                  </>
                ) : (
                  <polygon
                    points={ptsStr}
                    fill={obj.kind === 'blocking' ? '#334155' : obj.material === 'glass' ? '#38bdf8' : '#64748b'}
                    fillOpacity={obj.kind === 'blocking' ? 0.94 : 0.85}
                    stroke={isSelected ? '#0284c7' : '#0f172a'}
                    strokeWidth={isSelected ? 2.5 : 1.3}
                  />
                )}

                {obj.kind === 'blocking' ? (
                  <>
                    <text
                      x={cx}
                      y={cy - 2}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="700"
                      fill="#f8fafc"
                      className="pointer-events-none"
                    >
                      {obj.label}
                    </text>
                    <text
                      x={cx}
                      y={cy + 9}
                      textAnchor="middle"
                      fontSize="7.5"
                      fill="#cbd5e1"
                      className="pointer-events-none"
                    >
                      -{obj.penetrationLossDb.toFixed(0)} dB
                    </text>
                  </>
                ) : (
                  <g className="pointer-events-none" transform={`translate(${cx}, ${cy + halfHPx + 21})`}>
                    <rect
                      x={-Math.max(36, obj.label.length * 3.1)}
                      y="-9"
                      width={Math.max(72, obj.label.length * 6.2)}
                      height="13.5"
                      rx="3.5"
                      fill="rgba(255,255,255,0.9)"
                      stroke="#cbd5e1"
                      strokeWidth="0.7"
                    />
                    <text x="0" y="0.8" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0f172a">
                      {obj.label}
                    </text>
                  </g>
                )}

                {/* Selection handles for Rotate & Resize */}
                {isSelected && (
                  <>
                    <line x1={cx} y1={cy} x2={rotHandleX} y2={rotHandleY} stroke="#0284c7" strokeWidth="1.2" strokeDasharray="3 2" />
                    <circle
                      cx={rotHandleX}
                      cy={rotHandleY}
                      r="6"
                      fill="#ffffff"
                      stroke="#0284c7"
                      strokeWidth="2"
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const pt = toSvgCoords(e.clientX, e.clientY);
                        setDragState({
                          mode: 'rotate-obj',
                          objectId: obj.id,
                          startPointerX: pt.x,
                          startPointerY: pt.y,
                          origX: obj.x,
                          origY: obj.y,
                          origRot: obj.rotationDeg,
                        });
                      }}
                    />
                    <rect
                      x={sx(resizePt.x) - 5}
                      y={sy(resizePt.y) - 5}
                      width="10"
                      height="10"
                      rx="2"
                      fill="#0284c7"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                      className="cursor-nwse-resize"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const pt = toSvgCoords(e.clientX, e.clientY);
                        setDragState({
                          mode: 'resize-obj',
                          objectId: obj.id,
                          startPointerX: pt.x,
                          startPointerY: pt.y,
                          origX: obj.x,
                          origY: obj.y,
                          origW: obj.width,
                          origH: obj.height,
                        });
                      }}
                    />
                  </>
                )}
              </g>
            );
          })}

          {/* Transmitter (Tx) Antenna Icon — Draggable */}
          <g
            transform={`translate(${sx(scene.tx.x)}, ${sy(scene.tx.y)})`}
            className="cursor-grab"
            data-testid="birdeye-tx-node"
            onPointerDown={(e) => {
              e.stopPropagation();
              const pt = toSvgCoords(e.clientX, e.clientY);
              setDragState({ mode: 'tx', startPointerX: pt.x, startPointerY: pt.y, origX: scene.tx.x, origY: scene.tx.y });
            }}
          >
            <circle cx="0" cy="-14" r="16" fill="rgba(14,165,233,0.12)" stroke="#0e7490" strokeWidth="1" strokeDasharray="3 2" />
            <path d="M -8 18 L 0 -10 L 8 18 Z" fill="none" stroke="#1e293b" strokeWidth="1.6" />
            <line x1="-5" y1="8" x2="5" y2="8" stroke="#1e293b" strokeWidth="1.2" />
            <circle cx="0" cy="-12" r="3.2" fill="#0284c7" />
            <path d="M -7 -18 A 10 10 0 0 0 -7 -6" fill="none" stroke="#0e7490" strokeWidth="1.5" />
            <path d="M 7 -18 A 10 10 0 0 1 7 -6" fill="none" stroke="#0e7490" strokeWidth="1.5" />
            <rect x="-26" y="20" width="52" height="15" rx="4" fill="rgba(255,255,255,0.9)" stroke="#94a3b8" strokeWidth="0.8" />
            <text x="0" y="30.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#13253b">
              Tx ({scene.tx.x.toFixed(0)},{scene.tx.y.toFixed(0)})
            </text>
          </g>

          {/* Receiver (Rx) Dish Icon — Draggable */}
          <g
            transform={`translate(${sx(scene.rx.x)}, ${sy(scene.rx.y)})`}
            className="cursor-grab"
            data-testid="birdeye-rx-node"
            onPointerDown={(e) => {
              e.stopPropagation();
              const pt = toSvgCoords(e.clientX, e.clientY);
              setDragState({ mode: 'rx', startPointerX: pt.x, startPointerY: pt.y, origX: scene.rx.x, origY: scene.rx.y });
            }}
          >
            <circle cx="0" cy="0" r="14" fill="rgba(16,185,129,0.12)" stroke="#0f766e" strokeWidth="1" strokeDasharray="3 2" />
            <path d="M 6 -10 Q -8 0 6 10 Z" fill="#cbd5e1" stroke="#1e293b" strokeWidth="1.5" />
            <line x1="-2" y1="0" x2="-9" y2="0" stroke="#1e293b" strokeWidth="1.5" />
            <circle cx="-10" cy="0" r="2.2" fill="#0f766e" />
            <rect x="-26" y="17" width="52" height="15" rx="4" fill="rgba(255,255,255,0.9)" stroke="#94a3b8" strokeWidth="0.8" />
            <text x="0" y="27.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#13253b">
              Rx ({scene.rx.x.toFixed(0)},{scene.rx.y.toFixed(0)})
            </text>
          </g>
        </g>

        {/* Vertical Signal Strength / Amplitude Colorbar (matching PDF!) */}
        <g transform={`translate(${PAD_L + PLOT_W + 18}, ${PAD_T + 14})`}>
          <rect x="0" y="0" width="12" height={PLOT_H - 28} rx="2" fill="url(#wp-colorbar-v)" stroke="#475569" strokeWidth="0.8" />
          <text x="17" y="7" fontSize="9" fontWeight="700" fill="#0e7490">High</text>
          <text x="17" y="18" fontSize="7.5" fill="#475569">{heatmap.maxDbm.toFixed(0)} dBm</text>
          <text x="17" y={PLOT_H - 36} fontSize="9" fontWeight="700" fill="#881337">Low</text>
          <text x="17" y={PLOT_H - 25} fontSize="7.5" fill="#475569">Path Loss</text>
          <text
            x="40"
            y={(PLOT_H - 28) * 0.5}
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="600"
            fill="#334155"
            transform={`rotate(-90 40 ${(PLOT_H - 28) * 0.5})`}
          >
            Signal Strength / Amplitude
          </text>
        </g>
      </svg>
    </div>
  );
};
