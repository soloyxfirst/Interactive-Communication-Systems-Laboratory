import React, { useCallback, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  FlaskConical,
  HelpCircle,
  NotebookPen,
  PlayCircle,
  Sigma,
  Wrench,
} from 'lucide-react';
import { MathTex } from '../MathTex';
import {
  PROPAGATION_EXPERIMENTS,
  type PropagationExperimentId,
} from '../../data/propagationExperiments';
import type { ExperimentTemplate } from '../../data/experiments';
import type { SimulationResult } from '../../dsp/types';
import { savePropagationNote } from '../../utils/propagationExport';
import { FsplCurveLab } from './FsplCurveLab';
import { IonosphericDiagram } from './IonosphericDiagram';
import { Multipath2DDiagram } from './Multipath2DDiagram';
import { MultipathFadingLab } from './MultipathFadingLab';
import { PropagationComparisonPanel } from './PropagationComparisonPanel';

interface PropagationExperimentsPanelProps {
  sim?: SimulationResult;
  onBuildInSandbox?: (experiment: ExperimentTemplate) => void;
}

export const PropagationExperimentsPanel: React.FC<PropagationExperimentsPanelProps> = ({
  sim,
  onBuildInSandbox,
}) => {
  const [activeId, setActiveId] = useState<PropagationExperimentId>('prop-fspl');
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [latestParams, setLatestParams] = useState<Record<string, string | number>>({});
  const [latestResultText, setLatestResultText] = useState<string>('');

  const active =
    PROPAGATION_EXPERIMENTS.find((e) => e.id === activeId) ?? PROPAGATION_EXPERIMENTS[0];

  const handleMetricsUpdate = useCallback(
    (summary: Record<string, string | number>, resultText: string) => {
      setLatestParams(summary);
      setLatestResultText(resultText);
    },
    []
  );

  const handleSaveToNotes = () => {
    savePropagationNote({
      title: `Propagation Lab ${active.number}: ${active.title}`,
      body: active.theory,
      equations: active.equations.map((eq) => eq.latex),
      parameters:
        Object.keys(latestParams).length > 0
          ? latestParams
          : Object.fromEntries(active.givenParams.map((p) => [p.label, p.value])),
      observations: active.expectedObservations.join(' '),
      results: latestResultText || active.resultsAnalysis,
      moduleLabel: 'Propagation and Channel Experiments',
    });
    setSavedFeedback('Saved to Learning Notes!');
    setTimeout(() => setSavedFeedback(null), 2800);
  };

  return (
    <div className="flex flex-col gap-4" data-testid="propagation-experiments-panel">
      {/* Experiment Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {PROPAGATION_EXPERIMENTS.map((exp) => {
          const isSel = exp.id === active.id;
          return (
            <button
              key={exp.id}
              type="button"
              data-testid={`prop-exp-btn-${exp.id}`}
              onClick={() => {
                setActiveId(exp.id);
                setLatestParams({});
                setLatestResultText('');
              }}
              className={`text-left rounded-xl border p-3 transition-all flex flex-col gap-1 ${
                isSel
                  ? 'border-[#1d5bbf] bg-[#eef5ff] shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                    isSel ? 'bg-[#163458] text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  Exp {exp.number}
                </span>
                <span className="text-[10px] font-semibold text-slate-500">{exp.difficulty}</span>
              </div>
              <div className="text-xs font-bold text-[#13253b] leading-snug">{exp.shortTitle}</div>
            </button>
          );
        })}
      </div>

      {/* Main Active Experiment Header */}
      <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1d5bbf] mb-1">
            <FlaskConical className="w-4 h-4" />
            <span>Propagation &amp; Channel Experiment {active.number} of 5</span>
          </div>
          <h2 className="text-lg font-bold text-[#13253b]">{active.title}</h2>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">{active.objective}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="save-prop-note-btn"
            onClick={handleSaveToNotes}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#163458]"
          >
            <NotebookPen className="w-3.5 h-3.5" />
            <span>{savedFeedback ?? 'Save to Learning Notes'}</span>
          </button>
          <button
            type="button"
            data-testid="build-prop-in-sandbox-btn"
            onClick={() => onBuildInSandbox?.(active.sandboxTemplate)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-bold shadow-xs"
          >
            <PlayCircle className="w-4 h-4" />
            <span>BUILD EXPERIMENT IN SANDBOX</span>
          </button>
        </div>
      </div>

      {/* Interactive Experiment Workspace */}
      <section className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs">
        {active.id === 'prop-fspl' && <FsplCurveLab onParamsChange={handleMetricsUpdate} />}
        {active.id === 'prop-ionospheric' && <IonosphericDiagram onParamsChange={handleMetricsUpdate} />}
        {active.id === 'prop-multipath-2d' && <Multipath2DDiagram onParamsChange={handleMetricsUpdate} />}
        {active.id === 'prop-fading' && <MultipathFadingLab onParamsChange={handleMetricsUpdate} />}
        {active.id === 'prop-compare' && <PropagationComparisonPanel sim={sim} />}
      </section>

      {/* Theory, Given Parameters, Task & Observations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Theory & Given Params */}
        <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#163458]">
            <BookOpen className="w-4 h-4 text-[#1d5bbf]" />
            <span>Background Theory &amp; Given Parameters</span>
          </div>
          <p className="text-xs text-slate-700 leading-relaxed">{active.theory}</p>
          {active.modelNote && (
            <div className="text-[11px] text-sky-900 bg-sky-50 border border-sky-200 rounded-md px-2.5 py-1.5">
              {active.modelNote}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            {active.givenParams.map((gp) => (
              <div key={gp.label} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <div className="text-[10px] text-slate-500">{gp.label}</div>
                <div className="text-xs font-semibold font-mono text-[#13253b]">{gp.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Construction Task & Expected Observations */}
        <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#163458]">
            <Wrench className="w-4 h-4 text-[#1d5bbf]" />
            <span>Circuit Construction Task &amp; Observations</span>
          </div>
          <ol className="list-decimal list-inside flex flex-col gap-1.5 text-xs text-slate-700">
            {active.constructionTask.map((step, i) => (
              <li key={i} className="leading-snug">{step}</li>
            ))}
          </ol>
          <div className="border-t border-slate-200 pt-2.5">
            <div className="text-[11px] font-bold text-[#163458] mb-1.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Expected Observations
            </div>
            <ul className="list-disc list-inside flex flex-col gap-1 text-xs text-slate-600">
              {active.expectedObservations.map((obs, i) => (
                <li key={i} className="leading-snug">{obs}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Mathematical Learning Panel (KaTeX) */}
      <section className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#163458]">
            <Sigma className="w-4 h-4 text-[#1d5bbf]" />
            <span>Mathematical Learning Panel — Theory vs. Numerical Result</span>
          </div>
          {latestResultText && (
            <div className="text-[11px] font-mono bg-[#eef5ff] border border-sky-200 text-[#163458] px-2.5 py-1 rounded-md">
              Live: {latestResultText}
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {active.equations.map((eq) => (
            <div key={eq.label} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-1.5">
              <div className="text-[11px] font-bold text-[#163458]">{eq.label}</div>
              <div className="overflow-x-auto py-1">
                <MathTex math={eq.latex} display />
              </div>
              <div className="text-[11px] text-slate-600 leading-snug">{eq.description}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Results Analysis & Student Questions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#163458]">
            Results &amp; Analysis Guide
          </h3>
          <p className="text-xs text-slate-700 leading-relaxed">{active.resultsAnalysis}</p>
        </div>

        <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#163458]">
            <HelpCircle className="w-4 h-4 text-[#1d5bbf]" />
            <span>Student Analysis Questions</span>
          </div>
          <ol className="list-decimal list-inside flex flex-col gap-1.5 text-xs text-slate-700">
            {active.studentQuestions.map((q, i) => (
              <li key={i} className="leading-snug">{q}</li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
};
