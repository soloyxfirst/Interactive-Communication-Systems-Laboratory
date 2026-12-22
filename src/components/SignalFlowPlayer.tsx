import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import type { SignalFlowStage } from '../utils/signalFlowStages';

interface SignalFlowPlayerProps {
  title?: string;
  stages: SignalFlowStage[];
  activeSignalId?: string;
  onSelectStage: (stage: SignalFlowStage) => void;
  onPlayingStateChange?: (isPlaying: boolean, stage: SignalFlowStage | null) => void;
}

export const SignalFlowPlayer: React.FC<SignalFlowPlayerProps> = ({
  title = 'Signal Flow Playback',
  stages,
  activeSignalId,
  onSelectStage,
  onPlayingStateChange,
}) => {
  const [stageIndex, setStageIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);

  const safeIndex = Math.min(Math.max(0, stageIndex), Math.max(0, stages.length - 1));
  const currentStage = stages[safeIndex] ?? null;

  const stageIndexRef = useRef(safeIndex);
  stageIndexRef.current = safeIndex;
  const onSelectStageRef = useRef(onSelectStage);
  onSelectStageRef.current = onSelectStage;

  useEffect(() => {
    if (!activeSignalId || isPlaying) return;
    const matchIdx = stages.findIndex((s) => s.signalId === activeSignalId);
    if (matchIdx >= 0) {
      setStageIndex(matchIdx);
    }
  }, [activeSignalId, stages, isPlaying]);

  useEffect(() => {
    onPlayingStateChange?.(isPlaying, hasStarted ? currentStage : null);
  }, [isPlaying, hasStarted, currentStage, onPlayingStateChange]);

  useEffect(() => {
    if (!isPlaying || stages.length === 0) return;
    const timer = window.setInterval(() => {
      const next = (stageIndexRef.current + 1) % stages.length;
      stageIndexRef.current = next;
      setStageIndex(next);
      const st = stages[next];
      if (st) onSelectStageRef.current(st);
    }, 1700);
    return () => window.clearInterval(timer);
  }, [isPlaying, stages]);

  const jumpTo = (nextIdx: number) => {
    if (stages.length === 0) return;
    const wrapped = (nextIdx + stages.length) % stages.length;
    setStageIndex(wrapped);
    setHasStarted(true);
    const st = stages[wrapped];
    if (st) onSelectStage(st);
  };

  const handlePlayToggle = () => {
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      setHasStarted(true);
      setIsPlaying(true);
      if (currentStage) {
        onSelectStage(currentStage);
      }
    }
  };

  const handleRestart = () => {
    setStageIndex(0);
    setHasStarted(true);
    setIsPlaying(true);
    if (stages[0]) {
      onSelectStage(stages[0]);
    }
  };

  if (stages.length === 0) return null;

  return (
    <div
      data-testid="signal-flow-player"
      className="bg-white border border-slate-300/90 rounded-xl px-3.5 py-2.5 shadow-2xs flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-[#163458] whitespace-nowrap">{title}</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="text-xs font-mono text-[#1d5bbf] font-semibold truncate">
            {currentStage ? `${currentStage.label}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              jumpTo(safeIndex - 1);
            }}
            aria-label="Step Backward"
            title="Step Backward"
            className="p-1.5 rounded-lg border border-slate-300 bg-white text-[#163458] hover:bg-slate-50 transition-colors"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handlePlayToggle}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isPlaying
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-[#163458] hover:bg-[#1d5bbf] text-white'
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : hasStarted ? 'Resume' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              jumpTo(safeIndex + 1);
            }}
            aria-label="Step Forward"
            title="Step Forward"
            className="p-1.5 rounded-lg border border-slate-300 bg-white text-[#163458] hover:bg-slate-50 transition-colors"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleRestart}
            aria-label="Restart signal flow"
            title="Restart"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restart</span>
          </button>
        </div>
      </div>

      {/* Stage Stepper + Active Equation */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-1">
          {stages.map((st, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  jumpTo(idx);
                }}
                className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1d5bbf] text-white font-semibold'
                    : idx < safeIndex && hasStarted
                      ? 'bg-[#eef5ff] text-[#163458]'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st.shortLabel}
              </button>
            );
          })}
        </div>

        {currentStage && (
          <div className="text-[11px] text-slate-600 truncate max-w-full">
            <span className="font-mono font-semibold text-[#163458] mr-1.5">
              {currentStage.equation}
            </span>
            <span className="hidden sm:inline">— {currentStage.summary}</span>
          </div>
        )}
      </div>
    </div>
  );
};
