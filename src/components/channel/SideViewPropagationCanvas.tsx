import React, { useEffect, useRef, useState } from 'react';
import {
  getMountainHeightAtKm,
  type MountainObstacle,
  type SideViewSceneState,
  type WirelessEnvResult,
} from '../../dsp/wirelessEnvEngine';
import type { PropagationCanvasAnimProps } from './BirdEyePropagationCanvas';

interface SideViewPropagationCanvasProps {
  scene: SideViewSceneState;
  envResult: WirelessEnvResult;
  anim: PropagationCanvasAnimProps;
  svgRef?: React.RefObject<SVGSVGElement | null>;
  onUpdateMountain: (patch: Partial<MountainObstacle>) => void;
}

const VB_W = 900;
const VB_H = 500;
const PAD_L = 48;
const PAD_R = 48;
const GROUND_Y = 398;
const PLOT_W = VB_W - PAD_L - PAD_R;

export const SideViewPropagationCanvas: React.FC<SideViewPropagationCanvasProps> = ({
  scene,
  envResult,
  anim,
  svgRef,
  onUpdateMountain,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef(0);
  const sceneRef = useRef(scene);
  const resultRef = useRef(envResult);
  const animRef = useRef(anim);

  sceneRef.current = scene;
  resultRef.current = envResult;
  animRef.current = anim;

  const [dragMode, setDragMode] = useState<'move-mtn' | 'height-mtn' | null>(null);

  // Coordinate mapping for display (mountain exaggerated vertically for textbook clarity, exact physics in engine!)
  const sx = (xKm: number) => PAD_L + (xKm / scene.rangeKm) * PLOT_W;
  const maxTerrainDisplayM = Math.max(4800, scene.mountain.heightM * 1.25);
  const syTerrain = (hM: number) => GROUND_Y - (hM / maxTerrainDisplayM) * 168;

  // Ionosphere curved overhead ribbon geometry (generous clearance below header subtitle at y=38)
  const ionoBaseY = 152 - ((scene.ionoHeightKm - 100) / 360) * 28;
  const ionoCtrlY = ionoBaseY - 42;
  const txX = sx(0);
  const rxX = sx(scene.rangeKm);
  const txTopY = GROUND_Y - Math.max(54, Math.min(82, 46 + scene.txHeightM * 0.25));
  const rxTopY = GROUND_Y - Math.max(54, Math.min(82, 46 + scene.rxHeightM * 0.25));
  const crestKm = scene.mountain.x * scene.rangeKm;
  const crestX = sx(crestKm);
  const crestY = syTerrain(scene.mountain.heightM);
  const apexX = (txX + rxX) * 0.5;
  // For quadratic Bezier P(0.5) = 0.25*P0 + 0.5*P1 + 0.25*P2, solve P1.y so wave bends inside the ionized band
  const targetApexY = ionoCtrlY - 12;
  const skyCtrlY = 2 * targetApexY - 0.5 * (txTopY + rxTopY);
  const apexY = targetApexY;

  // Ref-driven canvas animation loop (emitted waves + crest diffraction + skywave packets)
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastDraw = 0;

    const drawFrame = (ts: number) => {
      rafId = requestAnimationFrame(drawFrame);
      const a = animRef.current;
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;
      if (a.isPlaying) {
        phaseRef.current += dt * 0.9 * a.speed;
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

      const curTxX = PAD_L;
      const curRxX = PAD_L + PLOT_W;
      const curTxTopY = GROUND_Y - Math.max(54, Math.min(82, 46 + sc.txHeightM * 0.25));
      const curRxTopY = GROUND_Y - Math.max(54, Math.min(82, 46 + sc.rxHeightM * 0.25));
      const curMaxH = Math.max(4800, sc.mountain.heightM * 1.25);
      const curCrestX = PAD_L + sc.mountain.x * PLOT_W;
      const curCrestY = GROUND_Y - (sc.mountain.heightM / curMaxH) * 168;
      const curIonoY = 152 - ((sc.ionoHeightKm - 100) / 360) * 28;
      const curIonoCtrlY = curIonoY - 42;
      const curTargetApexY = curIonoCtrlY - 12;
      const curSkyCtrlY = 2 * curTargetApexY - 0.5 * (curTxTopY + curRxTopY);

      // 1. Emitted wavefront arcs from Tx tower
      const maxR = 125;
      for (let i = 0; i < 5; i++) {
        const r = 14 + ((i * 26 + phaseRef.current * 48) % maxR);
        const alpha = Math.max(0.05, 0.55 * (1 - r / (maxR + 12)));
        ctx.strokeStyle = `rgba(14, 116, 144, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(curTxX + 6, curTxTopY, r, -Math.PI * 0.44, Math.PI * 0.22);
        ctx.stroke();
      }

      // 2. Curved skywave pulse packets (refracting back down OR escaping if f > MUF)
      if (sc.ionoEnabled) {
        const t = (phaseRef.current * 0.42) % 1;
        if (!res.ionoPenetrates) {
          // Exact quadratic Bezier matching SVG skywave refraction path
          const p0x = curTxX;
          const p0y = curTxTopY;
          const p1x = (curTxX + curRxX) * 0.5;
          const p1y = curSkyCtrlY;
          const p2x = curRxX;
          const p2y = curRxTopY;
          const u = 1 - t;
          const px = u * u * p0x + 2 * u * t * p1x + t * t * p2x;
          const py = u * u * p0y + 2 * u * t * p1y + t * t * p2y;

          ctx.fillStyle = '#06b6d4';
          ctx.beginPath();
          ctx.arc(px, py, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        } else {
          // Wave penetrates straight out through ionosphere!
          const px = curTxX + t * (PLOT_W * 0.62);
          const py = curTxTopY - t * (curTxTopY + 12);
          ctx.fillStyle = '#e11d48';
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Diffracted wave ripples radiating over the mountain crest
      if (sc.mountain.heightM > 80) {
        for (let i = 0; i < 4; i++) {
          const r = 18 + ((i * 22 + phaseRef.current * 36) % 92);
          const alpha = Math.max(0.04, 0.34 * (1 - r / 100));
          ctx.strokeStyle = `rgba(14, 116, 144, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(curCrestX, curCrestY, r, -Math.PI * 0.45, Math.PI * 0.16);
          ctx.stroke();
        }
      }

      // 4. Subtle received wavefront halo at Rx when signal arrives
      if (!res.ionoPenetrates || res.diffractionLossDb < 38) {
        const pulseR = 10 + ((phaseRef.current * 24) % 24);
        const alpha = Math.max(0.05, 0.38 * (1 - pulseR / 36));
        ctx.strokeStyle = `rgba(14, 165, 233, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(curRxX, curRxTopY, pulseR, Math.PI * 0.6, Math.PI * 1.4);
        ctx.stroke();
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    phaseRef.current = 0;
  }, [anim.resetToken]);

  useEffect(() => {
    if (anim.stepToken > 0) phaseRef.current += 0.18;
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
    if (!dragMode) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (dragMode === 'move-mtn') {
      const frac = Math.max(0.22, Math.min(0.78, (pt.x - PAD_L) / PLOT_W));
      onUpdateMountain({ x: Number(frac.toFixed(2)) });
    } else if (dragMode === 'height-mtn') {
      const hM = Math.max(200, Math.min(6000, ((GROUND_Y - pt.y) / 168) * maxTerrainDisplayM));
      onUpdateMountain({ heightM: Math.round(hM / 50) * 50 });
    }
  };

  // Sample mountain silhouette polygon for smooth peak / ridge / plateau
  const mtnSamples = 48;
  const mtnPoints: string[] = [];
  for (let i = 0; i <= mtnSamples; i++) {
    const xKm = (i / mtnSamples) * scene.rangeKm;
    const h = getMountainHeightAtKm(xKm, scene);
    mtnPoints.push(`${sx(xKm).toFixed(1)},${syTerrain(h).toFixed(1)}`);
  }
  const mtnPoly = `${PAD_L},${GROUND_Y} ${mtnPoints.join(' ')} ${PAD_L + PLOT_W},${GROUND_Y}`;

  // Shadow zone polygon on lee side of mountain
  const shadowPoly = `${crestX.toFixed(1)},${crestY.toFixed(1)} ${rxX.toFixed(1)},${GROUND_Y} ${sx(Math.min(scene.rangeKm, crestKm + scene.mountain.widthKm * 0.45)).toFixed(1)},${GROUND_Y}`;

  // Sunlit left slope highlight
  const leftSlopePts: string[] = [];
  for (let i = 0; i <= mtnSamples / 2; i++) {
    const xKm = (i / mtnSamples) * scene.rangeKm;
    if (xKm >= crestKm - scene.mountain.widthKm * 0.55 && xKm <= crestKm) {
      leftSlopePts.push(`${sx(xKm).toFixed(1)},${syTerrain(getMountainHeightAtKm(xKm, scene)).toFixed(1)}`);
    }
  }
  const leftHighlightPoly = `${leftSlopePts.join(' ')} ${crestX.toFixed(1)},${GROUND_Y} ${sx(Math.max(0, crestKm - scene.mountain.widthKm * 0.55)).toFixed(1)},${GROUND_Y}`;

  const losBlocked = envResult.directStatus === 'obstructed';

  return (
    <div
      ref={containerRef}
      data-testid="sideview-canvas-wrapper"
      className="relative w-full aspect-[900/500] bg-gradient-to-b from-[#eef6fc] via-[#f8fbff] to-[#e7eff7] border border-slate-300/90 rounded-xl overflow-hidden select-none touch-none"
    >
      {/* Ref-driven animated wavefront layer */}
      <canvas
        ref={waveCanvasRef}
        width={VB_W}
        height={VB_H}
        className="pointer-events-none absolute inset-0 w-full h-full"
      />

      <svg
        ref={svgRef}
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        className="absolute inset-0 w-full h-full"
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragMode(null)}
        onPointerLeave={() => setDragMode(null)}
      >
        <defs>
          <linearGradient id="sv-iono-band" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(14, 116, 144, 0.85)" />
            <stop offset="35%" stopColor="rgba(34, 211, 238, 0.65)" />
            <stop offset="75%" stopColor="rgba(14, 165, 233, 0.28)" />
            <stop offset="100%" stopColor="rgba(14, 165, 233, 0)" />
          </linearGradient>
          <linearGradient id="sv-mtn-dark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#64748b" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <linearGradient id="sv-mtn-light" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
          <linearGradient id="sv-shadow" x1="0" y1="0" x2="1" y2="0.4">
            <stop offset="0%" stopColor="rgba(30, 58, 95, 0.42)" />
            <stop offset="100%" stopColor="rgba(30, 58, 95, 0.08)" />
          </linearGradient>
          <linearGradient id="sv-colorbar-h" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#67e8f9" />
            <stop offset="36%" stopColor="#0e7490" />
            <stop offset="68%" stopColor="#1e3a5f" />
            <stop offset="100%" stopColor="#881337" />
          </linearGradient>
          <marker id="sv-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#0284c7" />
          </marker>
          <marker id="sv-arr-red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#be123c" />
          </marker>
        </defs>

        {/* Title matching reference PDF */}
        <text x={VB_W * 0.5} y={24} textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#13253b" letterSpacing="0.04em">
          RADIO WAVE PROPAGATION: IONOSPHERIC REFLECTION OVER MOUNTAIN OBSTACLE
        </text>
        <text x={VB_W * 0.5} y={38} textAnchor="middle" fontSize="9.5" fill="#475569">
          {scene.carrierFreqMHz.toFixed(1)} MHz · Range: {scene.rangeKm} km · Mountain: {scene.mountain.heightM} m · Simplified Educational Refraction &amp; ITU-R P.526 Diffraction Model
        </text>

        {/* Curved Glowing Ionized Atmospheric Layer (Refraction, NOT flat mirror!) */}
        {scene.ionoEnabled && (
          <g opacity={envResult.ionoPenetrates ? 0.58 : 1}>
            <path
              d={`M 0 ${ionoBaseY + 30} Q ${VB_W * 0.5} ${ionoCtrlY - 10} ${VB_W} ${ionoBaseY + 30} L ${VB_W} ${ionoBaseY - 28} Q ${VB_W * 0.5} ${ionoCtrlY - 72} 0 ${ionoBaseY - 28} Z`}
              fill="url(#sv-iono-band)"
            />
            {/* Layered luminous plasma ribbons */}
            <path
              d={`M 0 ${ionoBaseY + 8} Q ${VB_W * 0.5} ${ionoCtrlY - 34} ${VB_W} ${ionoBaseY + 8}`}
              fill="none"
              stroke="rgba(224,242,254,0.82)"
              strokeWidth="2.2"
            />
            <path
              d={`M 0 ${ionoBaseY} Q ${VB_W * 0.5} ${ionoCtrlY - 22} ${VB_W} ${ionoBaseY}`}
              fill="none"
              stroke="rgba(103,232,249,0.78)"
              strokeWidth="1.8"
            />
            <text x={VB_W * 0.5} y={ionoCtrlY - 26} textAnchor="middle" fontSize="11" fontWeight="800" fill="#0f3460">
              IONOSPHERE
            </text>
            <text x={VB_W * 0.5} y={ionoCtrlY - 13} textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#0e4f68">
              Ionized Refraction Layer · {scene.ionoHeightKm} km · MUF ≈ {envResult.mufMHz?.toFixed(1) ?? '—'} MHz ({scene.ionoCondition}, {scene.ionoTimeOfDay})
            </text>
          </g>
        )}

        {/* Curved Skywave Refraction Path OR Penetration Path when f > MUF */}
        {scene.ionoEnabled && !envResult.ionoPenetrates && (
          <g>
            <path
              d={`M ${txX} ${txTopY} Q ${apexX} ${skyCtrlY} ${rxX} ${rxTopY}`}
              fill="none"
              stroke="#0284c7"
              strokeWidth="2.4"
              markerMid="url(#sv-arr)"
              markerEnd="url(#sv-arr)"
            />
            <text x={VB_W * 0.25} y={ionoBaseY + 56} textAnchor="middle" fontSize="9" fontWeight="700" fill="#0f3460">
              IONOSPHERIC REFRACTION
            </text>
            <text x={VB_W * 0.25} y={ionoBaseY + 67} textAnchor="middle" fontSize="8" fill="#475569">
              (Skywave Propagation)
            </text>
            <text x={VB_W * 0.75} y={ionoBaseY + 56} textAnchor="middle" fontSize="9" fontWeight="700" fill="#0f3460">
              SKY-TO-GROUND RETURN
            </text>
            <text x={VB_W * 0.75} y={ionoBaseY + 67} textAnchor="middle" fontSize="8" fill="#475569">
              Delay ≈ {envResult.ionoDelayMs?.toFixed(2) ?? '—'} ms
            </text>
            <text x={apexX} y={apexY + 28} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0e7490">
              Skywave Bending Apex
            </text>
          </g>
        )}

        {scene.ionoEnabled && envResult.ionoPenetrates && (
          <g>
            <path
              d={`M ${txX} ${txTopY} L ${VB_W * 0.56} 28`}
              fill="none"
              stroke="#be123c"
              strokeWidth="2.2"
              strokeDasharray="6 4"
              markerEnd="url(#sv-arr-red)"
            />
            <rect x={VB_W * 0.32} y={ionoBaseY + 12} width="248" height="28" rx="6" fill="rgba(255,241,242,0.94)" stroke="#fda4af" />
            <text x={VB_W * 0.32 + 124} y={ionoBaseY + 25} textAnchor="middle" fontSize="9" fontWeight="800" fill="#9f1239">
              SKIP ZONE — PENETRATES IONOSPHERE
            </text>
            <text x={VB_W * 0.32 + 124} y={ionoBaseY + 35} textAnchor="middle" fontSize="8" fill="#881337">
              f ({scene.carrierFreqMHz.toFixed(1)} MHz) &gt; MUF ({envResult.mufMHz?.toFixed(1)} MHz)
            </text>
          </g>
        )}

        {/* First Fresnel Zone Dashed Reference */}
        <path
          d={`M ${txX} ${txTopY} Q ${crestX} ${Math.min(txTopY, rxTopY) - 24} ${rxX} ${rxTopY}`}
          fill="none"
          stroke="rgba(14,116,144,0.28)"
          strokeWidth="1"
          strokeDasharray="3 4"
        />

        {/* Terrain Shadow Zone behind Mountain */}
        {losBlocked && (
          <g>
            <polygon points={shadowPoly} fill="url(#sv-shadow)" />
            <text
              x={crestX + (rxX - crestX) * 0.42}
              y={GROUND_Y - 34}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="700"
              fill="#1e3a5f"
            >
              Terrain Shadow Zone
            </text>
            <text
              x={crestX + (rxX - crestX) * 0.42}
              y={GROUND_Y - 22}
              textAnchor="middle"
              fontSize="8"
              fill="#334155"
            >
              Severe Ground Path Loss
            </text>
          </g>
        )}

        {/* Diffracted Path Over Mountain Crest */}
        <path
          d={`M ${txX} ${txTopY} Q ${crestX} ${crestY - 24} ${rxX} ${rxTopY}`}
          fill="none"
          stroke="#0f766e"
          strokeWidth="2"
          strokeDasharray="6 3"
          markerEnd="url(#sv-arr)"
        />
        <text x={crestX + 18} y={crestY - 22} textAnchor="start" fontSize="8.8" fontWeight="700" fill="#0f766e">
          DIFFRACTED WAVES
        </text>
        <text x={crestX + 18} y={crestY - 12} textAnchor="start" fontSize="7.6" fill="#334155">
          ν = {envResult.diffractionNu?.toFixed(2) ?? '0'} · Loss = {envResult.diffractionLossDb.toFixed(1)} dB
        </text>

        {/* Direct LOS / Obstructed Ground Path */}
        <line
          x1={txX}
          y1={txTopY}
          x2={rxX}
          y2={rxTopY}
          stroke={losBlocked ? '#64748b' : '#0f3460'}
          strokeWidth={losBlocked ? '1.6' : '2.1'}
          strokeDasharray={losBlocked ? '6 4' : undefined}
        />
        <text
          x={(txX + crestX) * 0.52}
          y={(txTopY + rxTopY) * 0.5 - 8}
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="700"
          fill={losBlocked ? '#475569' : '#0f3460'}
        >
          {losBlocked ? 'OBSTRUCTED DIRECT PATH' : 'CLEAR DIRECT LOS'}
        </text>

        {/* Mountain Obstacle — Draggable left/right & resizable crest */}
        <g
          className="cursor-ew-resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            setDragMode('move-mtn');
          }}
        >
          <polygon points={mtnPoly} fill="url(#sv-mtn-dark)" stroke="#1e293b" strokeWidth="1.2" />
          <polygon points={leftHighlightPoly} fill="url(#sv-mtn-light)" opacity="0.72" />
          {/* Snow / rocky highlight cap */}
          <text x={crestX} y={GROUND_Y - 22} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#f8fafc">
            Mountain
          </text>
          <text x={crestX} y={GROUND_Y - 11} textAnchor="middle" fontSize="7.8" fill="#e2e8f0">
            {scene.mountain.heightM} m · {scene.mountain.shape}
          </text>
        </g>

        {/* Mountain Crest Vertical Resize Handle */}
        <circle
          cx={crestX}
          cy={crestY}
          r="6.5"
          fill="#ffffff"
          stroke="#0284c7"
          strokeWidth="2.2"
          className="cursor-ns-resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            setDragMode('height-mtn');
          }}
        />

        {/* Ground line */}
        <rect x="0" y={GROUND_Y} width={VB_W} height={VB_H - GROUND_Y} fill="#d8e3ed" />
        <line x1="0" y1={GROUND_Y} x2={VB_W} y2={GROUND_Y} stroke="#1e293b" strokeWidth="1.8" />

        {/* Tx Broadcast Lattice Tower */}
        <g transform={`translate(${txX}, ${GROUND_Y})`}>
          <path d="M -11 0 L 0 -64 L 11 0" fill="none" stroke="#1e293b" strokeWidth="1.8" />
          <line x1="-8" y1="-16" x2="8" y2="-16" stroke="#1e293b" strokeWidth="1.1" />
          <line x1="-5" y1="-34" x2="5" y2="-34" stroke="#1e293b" strokeWidth="1.1" />
          <circle cx="0" cy="-66" r="3.5" fill="#0284c7" />
          <text x="0" y="16" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#13253b">Transmitter (Tx)</text>
          <text x="0" y="27" textAnchor="middle" fontSize="8" fill="#475569">h = {scene.txHeightM} m</text>
        </g>

        {/* Rx Receiver Station Tower */}
        <g transform={`translate(${rxX}, ${GROUND_Y})`}>
          <path d="M -10 0 L 0 -60 L 10 0" fill="none" stroke="#1e293b" strokeWidth="1.8" />
          <line x1="-7" y1="-16" x2="7" y2="-16" stroke="#1e293b" strokeWidth="1.1" />
          <line x1="-4" y1="-32" x2="4" y2="-32" stroke="#1e293b" strokeWidth="1.1" />
          <circle cx="0" cy="-62" r="3.5" fill="#0f766e" />
          <text x="0" y="16" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#13253b">Receiver (Rx)</text>
          <text x="0" y="27" textAnchor="middle" fontSize="8" fill="#475569">h = {scene.rxHeightM} m</text>
        </g>

        {/* Horizontal Signal Intensity & Path Loss Scale Colorbar (matching PDF!) */}
        <g transform={`translate(${VB_W * 0.5 - 165}, ${GROUND_Y + 42})`}>
          <text x="165" y="-5" textAnchor="middle" fontSize="9" fontWeight="700" fill="#13253b">
            Signal Intensity &amp; Path Loss Scale
          </text>
          <rect x="0" y="0" width="330" height="12" rx="3" fill="url(#sv-colorbar-h)" stroke="#475569" strokeWidth="0.9" />
          <text x="0" y="24" textAnchor="start" fontSize="8" fontWeight="700" fill="#0e7490">High Strength</text>
          <text x="165" y="24" textAnchor="middle" fontSize="8" fill="#334155">Moderate</text>
          <text x="330" y="24" textAnchor="end" fontSize="8" fontWeight="700" fill="#881337">Low / Attenuated</text>
        </g>
      </svg>
    </div>
  );
};
