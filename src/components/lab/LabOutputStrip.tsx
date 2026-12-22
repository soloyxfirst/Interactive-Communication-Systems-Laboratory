import React, { useMemo } from 'react';
import { Maximize2 } from 'lucide-react';
import type { LabComputedWire, LabSimulationResult } from '../../lab/types';
import { TimeDomainPlot } from '../charts/TimeDomainPlot';

interface LabOutputStripProps {
  simulation: LabSimulationResult;
  selectedWireId: string | null;
  onSelectWire: (wireId: string) => void;
}

export const LabOutputStrip: React.FC<LabOutputStripProps> = ({
  simulation,
  selectedWireId,
  onSelectWire,
}) => {
  const outputCards = useMemo(() => {
    const computed = Object.values(simulation.wireSignals);
    if (computed.length === 0) return [] as Array<{ label: string; subtitle: string; cw: LabComputedWire }>;

    // Select up to 4 representative wires across stages in execution order
    const orderedIds = simulation.executionOrder;
    const sorted = [...computed].sort((a, b) => {
      const ia = orderedIds.indexOf(a.wire.fromNodeId);
      const ib = orderedIds.indexOf(b.wire.fromNodeId);
      return ia - ib;
    });

    // Pick evenly spaced wires if > 4 so Output 1..4 spans input -> mod -> channel -> demod
    let picked: LabComputedWire[];
    if (sorted.length <= 4) {
      picked = sorted;
    } else {
      picked = [
        sorted[0],
        sorted[Math.floor((sorted.length - 1) / 3)],
        sorted[Math.floor(((sorted.length - 1) * 2) / 3)],
        sorted[sorted.length - 1],
      ];
      // Deduplicate in case indices collided
      const seen = new Set<string>();
      const unique: LabComputedWire[] = [];
      for (const cw of [...picked, ...sorted]) {
        if (!seen.has(cw.wire.id) && unique.length < 4) {
          seen.add(cw.wire.id);
          unique.push(cw);
        }
      }
      picked = unique;
    }

    return picked.map((cw, idx) => ({
      label: `Output ${idx + 1}`,
      subtitle: `${cw.sourceNodeLabel} → ${cw.targetNodeLabel}`,
      cw,
    }));
  }, [simulation]);

  if (outputCards.length === 0) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((num) => (
          <div
            key={num}
            className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col justify-between h-36"
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#163458]">
              <span>Output {num}</span>
              <Maximize2 className="w-3.5 h-3.5 text-slate-300" />
            </div>
            <div className="text-[11px] text-slate-400 text-center my-auto">
              Connect blocks to observe signal
            </div>
            <div className="text-[11px] text-slate-400 text-center">No active wire</div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div data-testid="lab-output-strip" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      {outputCards.map((card) => {
        const isActive = card.cw.wire.id === selectedWireId;
        return (
          <div
            key={card.cw.wire.id}
            onClick={() => onSelectWire(card.cw.wire.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectWire(card.cw.wire.id);
              }
            }}
            className={`bg-white rounded-xl border p-3 flex flex-col gap-1.5 text-left cursor-pointer transition-all ${
              isActive
                ? 'border-[#1d5bbf] ring-2 ring-[#1d5bbf]/20 shadow-sm'
                : 'border-slate-200 hover:border-[#1d5bbf]/60 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#163458]">{card.label}</div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono tabular-nums text-slate-500">
                  {card.cw.stats.peakV.toFixed(2)}V ·{' '}
                  {card.cw.stats.dominantFreqHz >= 1000
                    ? `${(card.cw.stats.dominantFreqHz / 1000).toFixed(1)}kHz`
                    : `${Math.round(card.cw.stats.dominantFreqHz)}Hz`}
                </span>
                <button
                  type="button"
                  aria-label={`Inspect ${card.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectWire(card.cw.wire.id);
                  }}
                  className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-[#163458]"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="h-24 overflow-hidden pointer-events-none">
              <TimeDomainPlot signal={card.cw.signal} heightClass="h-24" compact hideScaleToolbar />
            </div>

            <div className="text-[11px] text-slate-600 truncate text-center font-medium">
              {card.subtitle}
            </div>
          </div>
        );
      })}
    </div>
  );
};
