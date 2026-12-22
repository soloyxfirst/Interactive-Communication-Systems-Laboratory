import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  FlaskConical,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  deleteCustomExperiment,
  loadAllExperiments,
  loadAllSavedWorkspaces,
  saveCustomExperiment,
  type ExperimentCategory,
  type ExperimentTemplate,
} from '../data/experiments';

interface ExperimentsPanelProps {
  onBuildInLab: (experiment: ExperimentTemplate) => void;
}

const CAT_LABELS: Record<'all' | ExperimentCategory, string> = {
  all: 'All (24+)',
  analog: 'Analog',
  digital: 'Digital',
  'signal-processing': 'Signal Processing',
};

const EMPTY_FORM = {
  id: '',
  title: '',
  category: 'analog' as ExperimentCategory,
  difficulty: 'Intermediate' as ExperimentTemplate['difficulty'],
  objective: '',
  theory: '',
  problemStatement: '',
  givenParamsText: 'Carrier Freq = 15 kHz\nMod Index = 0.7',
  expectedBehavior: '',
  observationsToMake: '',
  requiredComponentsText: 'Sine Wave Generator, AM Modulator, Envelope Detector, Time-Domain Signal Output',
  constructionText: 'Wire the source to the modulator.\nAttach the demodulator and output probe.',
  testingText: 'Measure output peak and frequency.\nCompare against expected reference.',
  resultsGuide: '',
  conclusion: '',
  hintsText: 'Start from the partial circuit placed in the Laboratory.',
};

export const ExperimentsPanel: React.FC<ExperimentsPanelProps> = ({ onBuildInLab }) => {
  const [experiments, setExperiments] = useState<ExperimentTemplate[]>(() => loadAllExperiments());
  const [savedWorkspaces, setSavedWorkspaces] = useState(() => loadAllSavedWorkspaces());
  const [category, setCategory] = useState<'all' | ExperimentCategory>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(() => experiments[0]?.id ?? '');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return experiments.filter((exp) => {
      if (category !== 'all' && exp.category !== category) return false;
      if (!q) return true;
      return (
        exp.title.toLowerCase().includes(q) ||
        exp.problemStatement.toLowerCase().includes(q) ||
        exp.objective.toLowerCase().includes(q)
      );
    });
  }, [experiments, category, search]);

  const active =
    filtered.find((e) => e.id === selectedId) ??
    experiments.find((e) => e.id === selectedId) ??
    filtered[0] ??
    null;

  const openCreateModal = () => {
    setForm({ ...EMPTY_FORM, id: `custom-${Date.now()}` });
    setModalOpen(true);
  };

  const openEditModal = (exp: ExperimentTemplate) => {
    setForm({
      id: exp.id,
      title: exp.title,
      category: exp.category,
      difficulty: exp.difficulty,
      objective: exp.objective,
      theory: exp.theory,
      problemStatement: exp.problemStatement,
      givenParamsText: exp.givenParams.map((p) => `${p.label} = ${p.value}`).join('\n'),
      expectedBehavior: exp.expectedBehavior,
      observationsToMake: exp.observationsToMake,
      requiredComponentsText: exp.requiredComponents.join(', '),
      constructionText: exp.constructionInstructions.join('\n'),
      testingText: exp.testingProcedure.join('\n'),
      resultsGuide: exp.resultsGuide,
      conclusion: exp.conclusion,
      hintsText: exp.hints.join('\n'),
    });
    setModalOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const givenParams = form.givenParamsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [lhs, ...rest] = line.split('=');
        return { label: lhs.trim(), value: rest.join('=').trim() || 'Specified' };
      });
    const requiredComponents = form.requiredComponentsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const constructionInstructions = form.constructionText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const testingProcedure = form.testingText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const hints = form.hintsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const existing = experiments.find((x) => x.id === form.id);
    const created: ExperimentTemplate = {
      id: form.id || `custom-${Date.now()}`,
      title: form.title.trim(),
      category: form.category,
      difficulty: form.difficulty,
      objective: form.objective.trim() || 'Investigate the configured communication system in the Laboratory.',
      theory: form.theory.trim() || 'Apply core modulation, channel, and signal-processing principles.',
      problemStatement: form.problemStatement.trim() || form.title.trim(),
      givenParams: givenParams.length > 0 ? givenParams : [{ label: 'Sampling Rate', value: '100 kHz' }],
      expectedBehavior: form.expectedBehavior.trim() || 'Observe output waveform and spectrum matching given parameters.',
      observationsToMake: form.observationsToMake.trim() || 'Record peak amplitude, dominant frequency, and MSE.',
      requiredComponents: requiredComponents.length > 0 ? requiredComponents : ['Sine Wave Generator', 'Time-Domain Signal Output'],
      recommendedBlockKinds: existing?.recommendedBlockKinds ?? ['sine', 'time-output', 'freq-output'],
      constructionInstructions: constructionInstructions.length > 0 ? constructionInstructions : ['Build the circuit using the required blocks.'],
      testingProcedure: testingProcedure.length > 0 ? testingProcedure : ['Inspect the output wire and compare results.'],
      resultsGuide: form.resultsGuide.trim() || 'Document measured waveforms and quantitative metrics.',
      conclusion: form.conclusion.trim() || 'Summarize key engineering takeaways from the experiment.',
      hints: hints.length > 0 ? hints : ['Use the Block Library to add required components.'],
      referenceKind: existing?.referenceKind ?? 'sine',
      referenceFreqHz: existing?.referenceFreqHz ?? 1000,
      referenceAmpV: existing?.referenceAmpV ?? 1,
      starterNodes: existing?.starterNodes ?? [
        {
          id: 'src-custom-1',
          kind: 'sine',
          label: 'Signal Source',
          x: 60,
          y: 140,
          width: 186,
          height: 112,
          rotation: 0,
          params: { amplitude: 1, frequency: 1000, phaseDeg: 0, dcOffset: 0, fs: '100000' },
        },
      ],
      starterWires: existing?.starterWires ?? [],
      isCustom: true,
    };

    const next = saveCustomExperiment(created);
    setExperiments(next);
    setSelectedId(created.id);
    setModalOpen(false);
  };

  const handleDelete = (id: string) => {
    const next = deleteCustomExperiment(id);
    setExperiments(next);
    setSavedWorkspaces(loadAllSavedWorkspaces());
    if (selectedId === id) {
      setSelectedId(next[0]?.id ?? '');
    }
  };

  return (
    <div data-testid="experiments-panel" className="flex flex-col gap-3.5">
      {/* Filter & Actions Bar */}
      <div className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'analog', 'digital', 'signal-processing'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                category === cat
                  ? 'bg-[#163458] text-white border-[#163458]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {CAT_LABELS[cat]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search experiments..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs w-48 focus:outline-none focus:border-[#1d5bbf]"
            />
          </div>
          <button
            type="button"
            data-testid="create-experiment-btn"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1d5bbf] hover:bg-[#163458] text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Experiment</span>
          </button>
        </div>
      </div>

      {/* Main Split View: Experiment Library List + 12-Field Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <aside className="lg:col-span-4 bg-white border border-slate-300/90 rounded-xl p-2.5 shadow-2xs flex flex-col gap-1.5 lg:max-h-[46rem] lg:overflow-y-auto overscroll-contain">
          {filtered.map((exp) => {
            const isActive = active?.id === exp.id;
            const hasSaved = Boolean(savedWorkspaces[exp.id]);
            return (
              <button
                key={exp.id}
                type="button"
                data-testid={`exp-item-${exp.id}`}
                onClick={() => setSelectedId(exp.id)}
                className={`text-left px-3 py-2.5 rounded-lg border transition-colors flex flex-col gap-1 ${
                  isActive
                    ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458]'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-[#1d5bbf]">
                    {exp.category === 'signal-processing' ? 'DSP' : exp.category} · {exp.difficulty}
                  </span>
                  <div className="flex items-center gap-1">
                    {exp.isCustom && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                        CUSTOM
                      </span>
                    )}
                    {hasSaved && (
                      <span title="Saved lab progress">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-xs font-bold leading-snug">{exp.title}</div>
                <div className="text-[11px] text-slate-500 line-clamp-1">{exp.objective}</div>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="text-xs text-slate-500 p-6 text-center">No experiments match your filter.</div>
          )}
        </aside>

        <section className="lg:col-span-8 bg-white border border-slate-300/90 rounded-xl p-5 shadow-2xs flex flex-col gap-4">
          {active ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <FlaskConical className="w-4 h-4 text-[#1d5bbf]" />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#1d5bbf]">
                      {active.category === 'signal-processing' ? 'Signal Processing' : `${active.category} Communication`}
                    </span>
                    <span className="text-slate-300">•</span>
                    <span className="text-[11px] font-medium text-slate-600">{active.difficulty}</span>
                    {savedWorkspaces[active.id] && (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold">
                        Progress Saved
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-bold text-[#13253b]">{active.title}</h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(active)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  {active.isCustom && (
                    <button
                      type="button"
                      onClick={() => handleDelete(active.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-xs font-medium text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="build-in-lab-btn"
                    onClick={() => onBuildInLab(active)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-bold shadow-xs"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Build in Laboratory</span>
                  </button>
                </div>
              </div>

              {/* 12 Required Experiment Fields clearly separating Given Info vs Student Discovery */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-blue-200 bg-[#f5f9ff]">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#1d5bbf] mb-1">
                    1. Learning Objective (Given)
                  </div>
                  <p className="text-slate-700 leading-relaxed">{active.objective}</p>
                </div>
                <div className="p-3 rounded-lg border border-blue-200 bg-[#f5f9ff]">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#1d5bbf] mb-1">
                    2. Background Theory (Given)
                  </div>
                  <p className="text-slate-700 leading-relaxed">{active.theory}</p>
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 text-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#163458] mb-1">
                  3. Problem Statement
                </div>
                <p className="text-slate-800 leading-relaxed font-medium">{active.problemStatement}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#163458] mb-1.5">
                    4. Given Parameters
                  </div>
                  <dl className="space-y-1 font-mono text-[11px]">
                    {active.givenParams.map((gp, i) => (
                      <div key={i} className="flex justify-between gap-2 border-b border-slate-100 pb-0.5">
                        <dt className="text-slate-500 font-sans">{gp.label}</dt>
                        <dd className="font-bold text-[#163458]">{gp.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#163458] mb-1.5">
                    5. Required Components
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {active.requiredComponents.map((c, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-medium text-[#163458]"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/50">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 mb-1">
                    6. Expected Behavior (Verify in Lab)
                  </div>
                  <p className="text-slate-700 leading-relaxed">{active.expectedBehavior}</p>
                </div>
                <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/50">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 mb-1">
                    7. What to Observe (Student Discovery)
                  </div>
                  <p className="text-slate-700 leading-relaxed">{active.observationsToMake}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#163458] mb-1.5">
                    8. Construction Instructions
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-slate-700 leading-relaxed">
                    {active.constructionInstructions.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#163458] mb-1.5">
                    9. Testing Procedure
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-slate-700 leading-relaxed">
                    {active.testingProcedure.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#163458] mb-1">
                    10. Results &amp; Observations Guide
                  </div>
                  <p className="text-slate-700 leading-relaxed">{active.resultsGuide}</p>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#163458] mb-1">
                    11. Conclusion
                  </div>
                  <p className="text-slate-700 leading-relaxed">{active.conclusion}</p>
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                Note: Clicking <strong>Build in Laboratory</strong> opens the full interactive Signal Flow Lab with a partial starter setup and a guided side panel. The completed solution circuit is intentionally withheld so students construct it themselves.
              </p>
            </>
          ) : (
            <div className="text-xs text-slate-500 py-10 text-center">Select an experiment to inspect details.</div>
          )}
        </section>
      </div>

      {/* Instructor / Student Experiment Creator & Editor Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="experiment-editor-modal"
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveForm}
            className="bg-white rounded-xl border border-slate-300 shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
          >
            <div className="bg-[#163458] text-white px-4 py-3 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold">Create / Edit Custom Experiment</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded hover:bg-white/15"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Title *</label>
                <input
                  type="text"
                  required
                  data-testid="exp-form-title"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Build an AM Envelope Detector"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as ExperimentCategory })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="analog">Analog Communication</option>
                  <option value="digital">Digital Communication</option>
                  <option value="signal-processing">Signal Processing</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Difficulty</label>
                <select
                  value={form.difficulty}
                  onChange={(e) => setForm({ ...form, difficulty: e.target.value as ExperimentTemplate['difficulty'] })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Learning Objective</label>
                <textarea
                  rows={2}
                  data-testid="exp-form-objective"
                  value={form.objective}
                  onChange={(e) => setForm({ ...form, objective: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Problem Statement</label>
                <textarea
                  rows={2}
                  data-testid="exp-form-problem"
                  value={form.problemStatement}
                  onChange={(e) => setForm({ ...form, problemStatement: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Background Theory</label>
                <textarea
                  rows={2}
                  value={form.theory}
                  onChange={(e) => setForm({ ...form, theory: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Given Parameters (Label = Value)</label>
                <textarea
                  rows={3}
                  value={form.givenParamsText}
                  onChange={(e) => setForm({ ...form, givenParamsText: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Required Components (comma-separated)</label>
                <textarea
                  rows={3}
                  value={form.requiredComponentsText}
                  onChange={(e) => setForm({ ...form, requiredComponentsText: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-[11px]"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Expected Behavior</label>
                <textarea
                  rows={2}
                  value={form.expectedBehavior}
                  onChange={(e) => setForm({ ...form, expectedBehavior: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">What to Observe</label>
                <textarea
                  rows={2}
                  value={form.observationsToMake}
                  onChange={(e) => setForm({ ...form, observationsToMake: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Construction Steps (one per line)</label>
                <textarea
                  rows={2}
                  value={form.constructionText}
                  onChange={(e) => setForm({ ...form, constructionText: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Testing Procedure (one per line)</label>
                <textarea
                  rows={2}
                  value={form.testingText}
                  onChange={(e) => setForm({ ...form, testingText: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Results &amp; Observations Guide</label>
                <input
                  type="text"
                  value={form.resultsGuide}
                  onChange={(e) => setForm({ ...form, resultsGuide: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Conclusion</label>
                <input
                  type="text"
                  value={form.conclusion}
                  onChange={(e) => setForm({ ...form, conclusion: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="exp-form-save"
                className="px-4 py-1.5 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-bold"
              >
                Save Experiment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
