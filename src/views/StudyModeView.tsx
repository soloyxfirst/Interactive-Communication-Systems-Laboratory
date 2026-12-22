import React, { useState } from 'react';
import { ArrowUpRight, BookOpen, CheckCircle2, ExternalLink, FileArchive, FlaskConical, NotebookPen, Radio } from 'lucide-react';
import { ExperimentsPanel } from '../components/ExperimentsPanel';
import { MathTex } from '../components/MathTex';
import { PropagationExperimentsPanel } from '../components/propagation/PropagationExperimentsPanel';
import { StructuredNotesPanel } from '../components/StructuredNotesPanel';
import { COURSE_NOTEBOOKS, STUDY_CONCEPTS, type StudyConcept } from '../data/studyConcepts';
import type { ExperimentTemplate } from '../data/experiments';
import {
  exportNotebookLmPackage,
  type NotebookLmAudioMeta,
  type NotebookLmVideoMeta,
} from '../dsp/exportUtils';
import type { SimulationParams, SimulationResult, SystemBlockId } from '../dsp/types';
import { loadStructuredNotes } from '../types/notes';
import type { NavTab } from './HomeView';

interface StudyModeViewProps {
  sim?: SimulationResult;
  audioMeta?: NotebookLmAudioMeta;
  videoMeta?: NotebookLmVideoMeta;
  onHighlightInSystem: (blockId: SystemBlockId, connId: string, tab: NavTab, preset?: Partial<SimulationParams>) => void;
  onBuildExperimentInLab?: (experiment: ExperimentTemplate) => void;
}

const CATEGORIES: Array<StudyConcept['category'] | 'All'> = [
  'All',
  'Foundations',
  'Domains & Spectra',
  'Modulation & Carrier',
  'Channel & Noise',
  'Time-Frequency & Sampling',
];

export const StudyModeView: React.FC<StudyModeViewProps> = ({
  sim,
  audioMeta,
  videoMeta,
  onHighlightInSystem,
  onBuildExperimentInLab,
}) => {
  const [subTab, setSubTab] = useState<'curriculum' | 'notes' | 'experiments' | 'propagation'>('curriculum');
  const [selectedCategory, setSelectedCategory] = useState<StudyConcept['category'] | 'All'>('All');
  const [activeId, setActiveId] = useState<string>(STUDY_CONCEPTS[0].id);
  const [completedIds, setCompletedIds] = useState<Record<string, boolean>>({});
  const [demoFreq, setDemoFreq] = useState<number>(20);
  const [demoMu, setDemoMu] = useState<number>(0.8);
  const [demoSampleRate, setDemoSampleRate] = useState<number>(120);
  const [quickExporting, setQuickExporting] = useState(false);

  const handleQuickExport = async () => {
    if (!sim) return;
    setQuickExporting(true);
    try {
      await exportNotebookLmPackage({
        sim,
        notes: loadStructuredNotes(),
        audioMeta,
        videoMeta,
      });
    } finally {
      setQuickExporting(false);
    }
  };

  const visibleConcepts =
    selectedCategory === 'All'
      ? STUDY_CONCEPTS
      : STUDY_CONCEPTS.filter((c) => c.category === selectedCategory);

  const active = STUDY_CONCEPTS.find((c) => c.id === activeId) ?? visibleConcepts[0];

  const renderInteractiveIllustration = (concept: StudyConcept) => {
    if (concept.visualType === 'am-fm-pm') {
      const ptsAm: string[] = [];
      const ptsFm: string[] = [];
      for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        const msg = Math.cos(2 * Math.PI * 2 * t);
        const yAm = 35 - 24 * (1 + demoMu * msg) * 0.5 * Math.cos(2 * Math.PI * 16 * t);
        const yFm = 35 - 22 * Math.cos(2 * Math.PI * 16 * t + 3.2 * Math.sin(2 * Math.PI * 2 * t));
        ptsAm.push(`${(i * 3.6).toFixed(1)},${yAm.toFixed(1)}`);
        ptsFm.push(`${(i * 3.6).toFixed(1)},${yFm.toFixed(1)}`);
      }
      return (
        <div className="border border-slate-200 rounded-md p-3 bg-slate-50 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800">Interactive Activity: Envelope vs. Angle Modulation</span>
            <label className="flex items-center gap-2 font-mono">
              <span>μ = {demoMu.toFixed(1)}</span>
              <input
                type="range"
                min={0.2}
                max={1.4}
                step={0.1}
                value={demoMu}
                onChange={(e) => setDemoMu(parseFloat(e.target.value))}
                className="w-24"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-white border border-slate-200 rounded p-2">
              <div className="text-[11px] font-mono text-slate-500 mb-1">
                AM Envelope {demoMu > 1 ? '(Overmodulated!)' : '(Linear)'}
              </div>
              <svg viewBox="0 0 360 70" className="w-full h-16">
                <polyline fill="none" stroke={demoMu > 1 ? '#dc2626' : '#0284c7'} strokeWidth="1.6" points={ptsAm.join(' ')} />
              </svg>
            </div>
            <div className="bg-white border border-slate-200 rounded p-2">
              <div className="text-[11px] font-mono text-slate-500 mb-1">
                FM Constant Envelope (Phase/Freq varies)
              </div>
              <svg viewBox="0 0 360 70" className="w-full h-16">
                <polyline fill="none" stroke="#059669" strokeWidth="1.6" points={ptsFm.join(' ')} />
              </svg>
            </div>
          </div>
        </div>
      );
    }

    if (concept.visualType === 'stft-sampling') {
      const nyquistOk = demoSampleRate > 2 * demoFreq;
      const numSamples = Math.max(4, Math.min(28, Math.round(demoSampleRate / 10)));
      const contPts: string[] = [];
      for (let i = 0; i <= 120; i++) {
        const t = i / 120;
        const y = 35 - 24 * Math.cos(2 * Math.PI * (demoFreq / 10) * t);
        contPts.push(`${(i * 3).toFixed(1)},${y.toFixed(1)}`);
      }
      return (
        <div className="border border-slate-200 rounded-md p-3 bg-slate-50 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800">
              Interactive Nyquist Sampling Check (f_max = {demoFreq} Hz)
            </span>
            <div className="flex items-center gap-3 font-mono">
              <label className="flex items-center gap-1.5">
                <span>f_s={demoSampleRate} Hz</span>
                <input
                  type="range"
                  min={20}
                  max={160}
                  step={5}
                  value={demoSampleRate}
                  onChange={(e) => setDemoSampleRate(Number(e.target.value))}
                  className="w-24"
                />
              </label>
              <span className={nyquistOk ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                {nyquistOk ? '● Aliasing-Free (f_s > 2f_max)' : '✖ Aliased (f_s ≤ 2f_max)'}
              </span>
            </div>
          </div>
          <svg viewBox="0 0 360 70" className="w-full h-16 bg-white border border-slate-200 rounded">
            <polyline fill="none" stroke="#94a3b8" strokeWidth="1.5" points={contPts.join(' ')} />
            {Array.from({ length: numSamples + 1 }, (_, k) => {
              const t = k / numSamples;
              const x = t * 360;
              const y = 35 - 24 * Math.cos(2 * Math.PI * (demoFreq / 10) * t);
              return (
                <g key={k}>
                  <line x1={x} y1={35} x2={x} y2={y} stroke={nyquistOk ? '#0284c7' : '#dc2626'} strokeWidth="1.5" />
                  <circle cx={x} cy={y} r="3" fill={nyquistOk ? '#0284c7' : '#dc2626'} />
                </g>
              );
            })}
          </svg>
        </div>
      );
    }

    if (concept.visualType === 'time-freq-phasor') {
      const cycles = Math.max(1, Math.round(demoFreq / 8));
      const pts: string[] = [];
      for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        pts.push(`${(i * 3.6).toFixed(1)},${(35 - 24 * Math.cos(2 * Math.PI * cycles * t)).toFixed(1)}`);
      }
      return (
        <div className="border border-slate-200 rounded-md p-3 bg-slate-50 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800">Time-Frequency-Phasor Equivalence</span>
            <label className="flex items-center gap-2 font-mono">
              <span>f = {demoFreq} Hz</span>
              <input
                type="range"
                min={8}
                max={64}
                step={4}
                value={demoFreq}
                onChange={(e) => setDemoFreq(Number(e.target.value))}
                className="w-24"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="bg-white border border-slate-200 rounded p-2">
              <div className="text-[11px] font-mono text-slate-500">Time Domain x(t)</div>
              <svg viewBox="0 0 360 70" className="w-full h-14">
                <polyline fill="none" stroke="#0284c7" strokeWidth="1.8" points={pts.join(' ')} />
              </svg>
            </div>
            <div className="bg-white border border-slate-200 rounded p-2">
              <div className="text-[11px] font-mono text-slate-500">Spectrum |X(f)|</div>
              <svg viewBox="0 0 180 70" className="w-full h-14">
                <line x1="10" y1="60" x2="170" y2="60" stroke="#cbd5e1" />
                <line
                  x1={10 + (demoFreq / 70) * 150}
                  y1="60"
                  x2={10 + (demoFreq / 70) * 150}
                  y2="14"
                  stroke="#f97316"
                  strokeWidth="3"
                />
                <circle cx={10 + (demoFreq / 70) * 150} cy="14" r="3.5" fill="#f97316" />
              </svg>
            </div>
            <div className="bg-white border border-slate-200 rounded p-2">
              <div className="text-[11px] font-mono text-slate-500">Phasor V = 1∠0°</div>
              <svg viewBox="0 0 100 70" className="w-full h-14">
                <circle cx="50" cy="35" r="24" fill="none" stroke="#e2e8f0" />
                <line x1="50" y1="35" x2="74" y2="35" stroke="#0284c7" strokeWidth="2.5" />
                <circle cx="74" cy="35" r="3" fill="#0284c7" />
              </svg>
            </div>
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div className="bg-white border border-slate-300/90 rounded-xl p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#13253b]">
            Study Mode — Conceptual Communication Systems Curriculum
          </h1>
          <p className="text-xs text-slate-500">
            Master foundational theory, equations, and physical meaning before running experiments in the interactive simulator.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setSubTab('curriculum')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                subTab === 'curriculum' ? 'bg-white text-[#163458] shadow-2xs' : 'text-slate-600'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Course Curriculum</span>
            </button>
            <button
              type="button"
              data-testid="structured-notes-tab"
              onClick={() => setSubTab('notes')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                subTab === 'notes' ? 'bg-white text-[#163458] shadow-2xs' : 'text-slate-600'
              }`}
            >
              <NotebookPen className="w-3.5 h-3.5" />
              <span>Structured Notes</span>
            </button>
            <button
              type="button"
              data-testid="experiments-tab"
              onClick={() => setSubTab('experiments')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                subTab === 'experiments' ? 'bg-white text-[#163458] shadow-2xs' : 'text-slate-600'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>Experiments</span>
            </button>
            <button
              type="button"
              data-testid="propagation-tab"
              onClick={() => setSubTab('propagation')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                subTab === 'propagation' ? 'bg-white text-[#163458] shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Propagation &amp; Channel</span>
            </button>
          </div>

          {sim && (
            <button
              type="button"
              disabled={quickExporting}
              onClick={handleQuickExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-semibold disabled:opacity-50"
            >
              <FileArchive className="w-3.5 h-3.5" />
              <span>{quickExporting ? 'Exporting...' : 'Export NotebookLM (.zip)'}</span>
            </button>
          )}

          <div className="text-xs font-mono font-semibold text-[#163458]">
            {Object.values(completedIds).filter(Boolean).length} / {STUDY_CONCEPTS.length} read
          </div>
        </div>
      </div>

      {subTab === 'propagation' ? (
        <PropagationExperimentsPanel
          sim={sim}
          onBuildInSandbox={(exp) => onBuildExperimentInLab?.(exp)}
        />
      ) : subTab === 'experiments' ? (
        <ExperimentsPanel onBuildInLab={(exp) => onBuildExperimentInLab?.(exp)} />
      ) : subTab === 'notes' ? (
        <StructuredNotesPanel sim={sim} audioMeta={audioMeta} videoMeta={videoMeta} />
      ) : (
        <>

      {/* NotebookLM Course Library */}
      <section
        data-testid="course-notebooks-bar"
        className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#1d5bbf]" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#163458]">
              NotebookLM Course Notebooks
            </h2>
          </div>
          <span className="text-[11px] text-slate-500 hidden sm:inline">
            Direct companion notebooks by topic
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {COURSE_NOTEBOOKS.map((nb) => {
            const isCurrent = active.notebookUrl === nb.url;
            return (
              <a
                key={nb.id}
                href={nb.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                  isCurrent
                    ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458]'
                    : 'border-slate-200 bg-slate-50 hover:bg-[#eef5ff] hover:border-[#1d5bbf]/60 text-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{nb.title}</div>
                  <div className="text-[11px] text-slate-500 truncate">{nb.scope}</div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-[#1d5bbf] shrink-0" />
              </a>
            );
          })}
        </div>
      </section>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              setSelectedCategory(cat);
              const first = cat === 'All' ? STUDY_CONCEPTS[0] : STUDY_CONCEPTS.find((c) => c.category === cat);
              if (first) setActiveId(first.id);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              selectedCategory === cat
                ? 'bg-[#163458] text-white'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Topic Index */}
        <aside className="lg:col-span-4 bg-white border border-slate-300/90 rounded-xl p-3 shadow-2xs flex flex-col gap-1 lg:max-h-[42rem] lg:overflow-y-auto">
          {visibleConcepts.map((c) => {
            const isSel = c.id === active.id;
            const isDone = Boolean(completedIds[c.id]);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveId(c.id)}
                className={`px-3 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                  isSel
                    ? 'bg-[#eef5ff] border border-[#1d5bbf] text-[#163458] font-semibold'
                    : 'hover:bg-slate-50 text-slate-700 border border-transparent'
                }`}
              >
                <span className="truncate">
                  {String(c.order).padStart(2, '0')}. {c.title}
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {c.notebookUrl && (
                    <span
                      title={c.notebookLabel ?? 'Reference Notebook'}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-100 text-[#1d5bbf] text-[10px] font-semibold"
                    >
                      <BookOpen className="w-2.5 h-2.5" />
                      <span>Note</span>
                    </span>
                  )}
                  {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                </span>
              </button>
            );
          })}
        </aside>

        {/* Concept Study Sheet */}
        <article className="lg:col-span-8 bg-white border border-slate-300/90 rounded-xl p-5 shadow-2xs flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="text-xs text-[#1d5bbf] font-semibold">
                {active.category} · Lesson {active.order} of {STUDY_CONCEPTS.length}
              </div>
              <h2 className="text-xl font-bold text-[#13253b] mt-0.5">{active.title}</h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setCompletedIds((prev) => ({ ...prev, [active.id]: !prev[active.id] }))
                }
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  completedIds[active.id]
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {completedIds[active.id] ? 'Completed' : 'Mark Read'}
              </button>

              <button
                type="button"
                onClick={() =>
                  onHighlightInSystem(
                    active.highlightBlock,
                    active.highlightConnection,
                    'system-layout'
                  )
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <span>Highlight in System Diagram</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <section className="space-y-1">
            <h3 className="text-xs font-bold text-[#163458]">1. Conceptual Explanation</h3>
            <p className="text-sm text-slate-700 leading-relaxed">{active.explanation}</p>
          </section>

          <section className="p-3.5 rounded-lg bg-[#163458] text-white border border-[#122a47]">
            <div className="text-[11px] font-mono text-sky-200 mb-1.5">2. Mathematical Definition</div>
            <MathTex
              math={active.mathDefinition}
              autoConvert
              display
              className="text-white text-base py-1"
            />
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <section className="p-3.5 rounded-md border border-slate-200 bg-slate-50">
              <h3 className="text-xs font-semibold text-slate-800 mb-1">3. Physical Meaning</h3>
              <p className="text-xs text-slate-700 leading-relaxed">{active.physicalMeaning}</p>
            </section>
            <section className="p-3.5 rounded-md border border-slate-200 bg-slate-50">
              <h3 className="text-xs font-semibold text-slate-800 mb-1">4. Engineering Application</h3>
              <p className="text-xs text-slate-700 leading-relaxed">{active.engineeringApplication}</p>
            </section>
          </div>

          {active.notebookUrl && (
            <section className="p-3.5 rounded-lg border border-[#1d5bbf]/30 bg-[#eef5ff] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <BookOpen className="w-4 h-4 text-[#1d5bbf] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#163458]">
                    Reference Study Notebook
                  </div>
                  <div className="text-xs text-slate-600 truncate">
                    {active.notebookLabel ?? active.title}
                  </div>
                </div>
              </div>
              <a
                href={active.notebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Notebook</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </section>
          )}

          {renderInteractiveIllustration(active)}
        </article>
      </div>
        </>
      )}
    </div>
  );
};
