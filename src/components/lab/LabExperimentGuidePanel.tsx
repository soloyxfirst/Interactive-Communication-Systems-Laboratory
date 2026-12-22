import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Lightbulb,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type { ExperimentTemplate } from '../../data/experiments';
import type { LabComputedWire } from '../../lab/types';
import { buildReferenceSignalFromParams, compareSignals } from '../../utils/experimentCompare';

interface LabExperimentGuidePanelProps {
  experiment: ExperimentTemplate;
  inspectedWire: LabComputedWire | null;
  notes: string;
  onChangeNotes: (notes: string) => void;
  onSaveProgress: () => void;
  onResetExperiment: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onExit: () => void;
  justSaved: boolean;
}

export const LabExperimentGuidePanel: React.FC<LabExperimentGuidePanelProps> = ({
  experiment,
  inspectedWire,
  notes,
  onChangeNotes,
  onSaveProgress,
  onResetExperiment,
  onExportJson,
  onExportCsv,
  onExit,
  justSaved,
}) => {
  const [hintsOpen, setHintsOpen] = useState(false);

  const comparison = useMemo(() => {
    if (!inspectedWire) return null;
    const expected = buildReferenceSignalFromParams(
      experiment.referenceKind,
      inspectedWire.signal.time,
      inspectedWire.signal.fs,
      experiment.referenceAmpV,
      experiment.referenceFreqHz
    );
    const metrics = compareSignals(inspectedWire.signal, expected);
    return { expected, metrics };
  }, [experiment, inspectedWire]);

  const overlayPath = useMemo(() => {
    if (!comparison || !inspectedWire) return null;
    const a = inspectedWire.signal.samples;
    const e = comparison.expected.samples;
    const count = Math.min(240, a.length, e.length);
    if (count < 4) return null;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < count; i++) {
      if (a[i] < min) min = a[i];
      if (a[i] > max) max = a[i];
      if (e[i] < min) min = e[i];
      if (e[i] > max) max = e[i];
    }
    const span = Math.max(0.1, max - min);
    const toPath = (arr: Float64Array) => {
      const pts: string[] = [];
      const steps = 80;
      for (let s = 0; s < steps; s++) {
        const idx = Math.floor((s / (steps - 1)) * (count - 1));
        const x = (s / (steps - 1)) * 220;
        const y = 58 - ((arr[idx] - min) / span) * 50 - 4;
        pts.push(`${s === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
      }
      return pts.join(' ');
    };
    return { actual: toPath(a), expected: toPath(e) };
  }, [comparison, inspectedWire]);

  return (
    <aside
      data-testid="lab-experiment-guide"
      className="w-full xl:w-80 shrink-0 bg-white border border-[#1d5bbf]/30 rounded-xl shadow-sm flex flex-col max-h-[calc(100vh-8rem)] xl:overflow-y-auto overscroll-contain"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-[#eef5ff] border-b border-[#1d5bbf]/20 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#1d5bbf]">
            <FlaskConical className="w-3.5 h-3.5" />
            <span>Experiment Guide</span>
          </div>
          <h2 className="text-xs font-bold text-[#163458] leading-snug mt-0.5">
            {experiment.title}
          </h2>
        </div>
        <button
          type="button"
          onClick={onExit}
          title="Exit Experiment Mode"
          aria-label="Exit Experiment Mode"
          className="p-1 rounded hover:bg-white text-slate-500 hover:text-slate-800 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-3.5 flex flex-col gap-3 text-xs">
        {/* Actions */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="exp-save-btn"
            onClick={onSaveProgress}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
              justSaved
                ? 'bg-emerald-600 text-white'
                : 'bg-[#163458] text-white hover:bg-[#1d4678]'
            }`}
          >
            {justSaved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{justSaved ? 'Saved' : 'Save Progress'}</span>
          </button>
          <button
            type="button"
            data-testid="exp-reset-btn"
            onClick={onResetExperiment}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 flex items-center justify-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700 flex items-center justify-center gap-1"
          >
            <Download className="w-3 h-3" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={onExportCsv}
            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700 flex items-center justify-center gap-1"
          >
            <FileSpreadsheet className="w-3 h-3" />
            <span>Export CSV</span>
          </button>
        </div>

        {/* Live Expected vs Actual Comparison */}
        <div
          data-testid="exp-comparison-card"
          className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#163458]">Expected vs. Actual</span>
            {comparison && (
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                  comparison.metrics.status === 'match'
                    ? 'bg-emerald-100 text-emerald-800'
                    : comparison.metrics.status === 'partial'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-rose-100 text-rose-800'
                }`}
              >
                {comparison.metrics.status === 'match'
                  ? 'Aligned'
                  : comparison.metrics.status === 'partial'
                    ? 'Partial'
                    : 'Build / Tune'}
              </span>
            )}
          </div>
          {comparison && overlayPath ? (
            <>
              <svg viewBox="0 0 220 62" className="w-full h-14 bg-white rounded border border-slate-200">
                <line x1="0" y1="31" x2="220" y2="31" stroke="#e2e8f0" strokeWidth="0.8" />
                <path d={overlayPath.expected} fill="none" stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="3 2" />
                <path d={overlayPath.actual} fill="none" stroke="#1d5bbf" strokeWidth="1.5" />
              </svg>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-mono tabular-nums">
                <span className="text-slate-500">MSE</span>
                <span className="text-right font-semibold text-[#163458]">{comparison.metrics.mse.toFixed(3)}</span>
                <span className="text-slate-500">RMSE</span>
                <span className="text-right font-semibold text-[#163458]">{comparison.metrics.rmse.toFixed(3)} V</span>
                <span className="text-slate-500">Corr (r)</span>
                <span className="text-right font-semibold text-[#1d5bbf]">{comparison.metrics.correlation.toFixed(3)}</span>
                <span className="text-slate-500">Δ Peak</span>
                <span className="text-right text-slate-700">{comparison.metrics.amplitudeDiffV.toFixed(2)} V</span>
                <span className="text-slate-500">Δ Freq</span>
                <span className="text-right text-slate-700">{comparison.metrics.dominantFreqDiffHz.toFixed(1)} Hz</span>
              </div>
              <div className="flex items-center gap-3 text-[9px] text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="w-3 h-0.5 bg-[#1d5bbf] inline-block" /> Actual
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-3 h-0.5 border-t border-dashed border-slate-400 inline-block" /> Expected
                </span>
              </div>
            </>
          ) : (
            <p className="text-[11px] text-slate-500 leading-snug">
              Wire your blocks and select any output wire to compare its waveform against the reference target.
            </p>
          )}
        </div>

        {/* Problem Statement */}
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">
            Problem Statement
          </h3>
          <p className="text-[11px] text-slate-700 leading-relaxed">{experiment.problemStatement}</p>
        </div>

        {/* Given Parameters */}
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">
            Given Parameters
          </h3>
          <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
            {experiment.givenParams.map((gp, i) => (
              <div key={i} className="flex items-center justify-between px-2.5 py-1 text-[11px]">
                <span className="text-slate-600">{gp.label}</span>
                <span className="font-mono font-semibold text-[#163458]">{gp.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Required Components */}
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">
            Required Components
          </h3>
          <ul className="space-y-1 text-[11px] text-slate-700 list-disc pl-4">
            {experiment.requiredComponents.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>

        {/* Construction Instructions */}
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">
            Construction Steps
          </h3>
          <ol className="space-y-1 text-[11px] text-slate-700 list-decimal pl-4">
            {experiment.constructionInstructions.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>

        {/* Collapsible Hints (no completed solution!) */}
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setHintsOpen((o) => !o)}
            className="w-full px-2.5 py-1.5 flex items-center justify-between text-[11px] font-semibold text-amber-900"
          >
            <span className="flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
              Hints ({experiment.hints.length})
            </span>
            {hintsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
          {hintsOpen && (
            <ul className="px-6 pb-2.5 space-y-1 text-[11px] text-amber-950 list-disc">
              {experiment.hints.map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ul>
          )}
        </div>

        {/* Student Observations */}
        <div>
          <label
            htmlFor="exp-student-notes"
            className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1"
          >
            Observation Notes
          </label>
          <textarea
            id="exp-student-notes"
            value={notes}
            onChange={(e) => onChangeNotes(e.target.value)}
            rows={4}
            placeholder="Record measured values, observations, and answers here..."
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] text-slate-800 focus:outline-none focus:border-[#1d5bbf]"
          />
        </div>
      </div>
    </aside>
  );
};
