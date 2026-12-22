import React, { useMemo, useState } from 'react';
import { Download, FileArchive, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import {
  exportNotebookLmPackage,
  type NotebookLmAudioMeta,
  type NotebookLmVideoMeta,
} from '../dsp/exportUtils';
import type { SimulationResult } from '../dsp/types';
import {
  NOTE_CATEGORIES,
  loadStructuredNotes,
  saveStructuredNotes,
  type NoteCategory,
  type StructuredNote,
} from '../types/notes';
import { MathTex } from './MathTex';

interface StructuredNotesPanelProps {
  sim?: SimulationResult;
  audioMeta?: NotebookLmAudioMeta;
  videoMeta?: NotebookLmVideoMeta;
}

const CATEGORY_BADGE_STYLE: Record<NoteCategory, string> = {
  Theory: 'border-sky-300 bg-sky-50 text-sky-900',
  Experiment: 'border-indigo-300 bg-indigo-50 text-indigo-900',
  'Mathematical Derivation': 'border-violet-300 bg-violet-50 text-violet-900',
  'Signal Observation': 'border-teal-300 bg-teal-50 text-teal-900',
  'Important Results': 'border-amber-300 bg-amber-50 text-amber-900',
  'Personal Notes': 'border-slate-300 bg-slate-100 text-slate-800',
};

export const StructuredNotesPanel: React.FC<StructuredNotesPanelProps> = ({
  sim,
  audioMeta,
  videoMeta,
}) => {
  const [notes, setNotes] = useState<StructuredNote[]>(() => loadStructuredNotes());
  const [categoryFilter, setCategoryFilter] = useState<NoteCategory | 'All'>('All');
  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Draft form state
  const [draftTitle, setDraftTitle] = useState('');
  const [draftCategory, setDraftCategory] = useState<NoteCategory>('Experiment');
  const [draftBody, setDraftBody] = useState('');
  const [draftEquation, setDraftEquation] = useState('');
  const [draftObservations, setDraftObservations] = useState('');
  const [draftResults, setDraftResults] = useState('');
  const [draftRefs, setDraftRefs] = useState('');

  const filteredNotes = useMemo(
    () =>
      categoryFilter === 'All'
        ? notes
        : notes.filter((n) => n.category === categoryFilter),
    [notes, categoryFilter]
  );

  const persist = (next: StructuredNote[]) => {
    setNotes(next);
    saveStructuredNotes(next);
  };

  const resetDraft = () => {
    setDraftTitle('');
    setDraftCategory('Experiment');
    setDraftBody('');
    setDraftEquation('');
    setDraftObservations('');
    setDraftResults('');
    setDraftRefs('');
    setIsCreating(false);
    setEditingId(null);
  };

  const startEdit = (note: StructuredNote) => {
    setEditingId(note.id);
    setIsCreating(true);
    setDraftTitle(note.title);
    setDraftCategory(note.category);
    setDraftBody(note.body);
    setDraftEquation(note.equations.join('\n'));
    setDraftObservations(note.observations);
    setDraftResults(note.results);
    setDraftRefs(note.references.join(', '));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim()) return;
    const now = new Date().toISOString();
    const equations = draftEquation
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const references = draftRefs
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (editingId) {
      persist(
        notes.map((n) =>
          n.id === editingId
            ? {
                ...n,
                title: draftTitle.trim(),
                category: draftCategory,
                body: draftBody.trim(),
                equations,
                observations: draftObservations.trim(),
                results: draftResults.trim(),
                references,
                updatedAt: now,
              }
            : n
        )
      );
    } else {
      const nextNote: StructuredNote = {
        id: `note-${Date.now()}`,
        title: draftTitle.trim(),
        category: draftCategory,
        body: draftBody.trim(),
        equations,
        parameters: sim
          ? {
              Modulation: sim.params.modulationType,
              'Carrier f_c': `${sim.params.carrierFrequency} Hz`,
              'Message f_m': `${sim.params.messageFrequency} Hz`,
              'SNR (dB)': sim.params.snrDb,
            }
          : {},
        observations: draftObservations.trim(),
        results: draftResults.trim(),
        references,
        attachments: [],
        createdAt: now,
        updatedAt: now,
      };
      persist([nextNote, ...notes]);
    }
    resetDraft();
  };

  const handleDelete = (id: string) => {
    persist(notes.filter((n) => n.id !== id));
  };

  const handleExportZip = async () => {
    if (!sim) {
      setExportStatus('Simulation state unavailable for export.');
      return;
    }
    setIsExporting(true);
    setExportStatus(null);
    try {
      const manifest = await exportNotebookLmPackage({
        sim,
        notes,
        audioMeta,
        videoMeta,
      });
      setExportStatus(
        `Exported ZIP (${manifest.categories.labNotes.length} notes, ${manifest.categories.waveforms.length} waveform files, manifest.json).`
      );
    } catch {
      setExportStatus('Failed to generate NotebookLM ZIP package.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3.5" data-testid="structured-notes-panel">
      {/* Toolbar */}
      <div className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['All', ...NOTE_CATEGORIES] as Array<NoteCategory | 'All'>).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[#163458] text-white'
                  : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (isCreating) resetDraft();
              else setIsCreating(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1d5bbf] bg-[#eef5ff] hover:bg-blue-100 text-xs font-semibold text-[#163458]"
          >
            {isCreating ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{isCreating ? 'Cancel' : 'New Structured Note'}</span>
          </button>

          <button
            type="button"
            data-testid="export-notebooklm-btn"
            disabled={isExporting || !sim}
            onClick={handleExportZip}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-semibold disabled:opacity-50"
          >
            <FileArchive className="w-3.5 h-3.5" />
            <span>{isExporting ? 'Packaging...' : 'Export NotebookLM (.zip)'}</span>
          </button>
        </div>
      </div>

      {exportStatus && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span className="font-medium">{exportStatus}</span>
          <span className="text-[11px] text-emerald-700">
            Includes static Markdown, PNG, CSV &amp; manifest.json (11 categories).
          </span>
        </div>
      )}

      {/* Honest compatibility note */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 flex items-center justify-between gap-2">
        <span>
          Notes saved from the Signal Flow Lab inspector appear here automatically with attached waveform PNG snapshots.
        </span>
        <span className="font-mono text-slate-500 shrink-0">{notes.length} saved</span>
      </div>

      {/* Create / Edit Form */}
      {isCreating && (
        <form
          onSubmit={handleSave}
          className="bg-white border-2 border-[#1d5bbf]/60 rounded-xl p-4 shadow-2xs flex flex-col gap-3"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-[#163458]">
              {editingId ? 'Edit Structured Note' : 'Create Structured Note'}
            </h3>
            <button
              type="button"
              onClick={resetDraft}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Close note form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="md:col-span-2 flex flex-col gap-1 text-xs">
              <span className="font-semibold text-slate-700">Title *</span>
              <input
                type="text"
                required
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="e.g., BPSK Carrier Recovery Observation"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-semibold text-slate-700">Category</span>
              <select
                value={draftCategory}
                onChange={(e) => setDraftCategory(e.target.value as NoteCategory)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900"
              >
                {NOTE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-slate-700">Body / Explanation</span>
            <textarea
              rows={3}
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              placeholder="Write your engineering explanation or derivation summary..."
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-slate-700">
              LaTeX Equations (one per line, rendered via KaTeX)
            </span>
            <textarea
              rows={2}
              value={draftEquation}
              onChange={(e) => setDraftEquation(e.target.value)}
              placeholder={'s_{\\text{BPSK}}(t) = \\pm A_c \\cos(2\\pi f_c t)'}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-[11px] text-slate-900"
            />
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-semibold text-slate-700">Signal Observations</span>
              <textarea
                rows={2}
                value={draftObservations}
                onChange={(e) => setDraftObservations(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-semibold text-slate-700">Important Results</span>
              <textarea
                rows={2}
                value={draftResults}
                onChange={(e) => setDraftResults(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-slate-700">References (comma-separated)</span>
            <input
              type="text"
              value={draftRefs}
              onChange={(e) => setDraftRefs(e.target.value)}
              placeholder="Course PDF Ch. 4, Lab Preset: Complete Digital Chain"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900"
            />
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={resetDraft}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-semibold"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{editingId ? 'Update Note' : 'Save Note'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Independent Bordered Note Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredNotes.map((note) => (
          <article
            key={note.id}
            data-testid={`structured-note-card-${note.id}`}
            className="bg-white border-2 border-slate-300 rounded-xl p-4 shadow-2xs flex flex-col gap-3"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wide ${CATEGORY_BADGE_STYLE[note.category]}`}
                  >
                    {note.category}
                  </span>
                  {note.interactiveSource && (
                    <span className="px-1.5 py-0.5 rounded border border-blue-200 bg-blue-50 text-[10px] font-mono text-[#1d5bbf]">
                      Lab Snapshot
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-[#13253b] leading-snug">{note.title}</h3>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => startEdit(note)}
                  title="Edit note"
                  className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-[#163458]"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(note.id)}
                  title="Delete note"
                  className="p-1.5 rounded border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">{note.body}</p>

            {note.equations.length > 0 && (
              <div className="rounded-lg border border-blue-200 bg-[#f5f9ff] px-3 py-2 flex flex-col gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wide text-[#163458]">
                  Equations
                </span>
                {note.equations.map((eq, idx) => (
                  <MathTex key={idx} math={eq} autoConvert display className="text-[#163458] text-sm" />
                ))}
              </div>
            )}

            {Object.keys(note.parameters).length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                  Parameters
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono">
                  {Object.entries(note.parameters).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2 truncate">
                      <span className="text-slate-500 truncate">{k}:</span>
                      <span className="font-semibold text-[#163458]">{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(note.observations || note.results) && (
              <div className="grid grid-cols-1 gap-2 text-xs">
                {note.observations && (
                  <div className="border-l-2 border-teal-500 bg-teal-50/50 pl-2.5 py-1">
                    <strong className="text-teal-900">Observation:</strong>{' '}
                    <span className="text-slate-700">{note.observations}</span>
                  </div>
                )}
                {note.results && (
                  <div className="border-l-2 border-amber-500 bg-amber-50/50 pl-2.5 py-1">
                    <strong className="text-amber-900">Result:</strong>{' '}
                    <span className="text-slate-700">{note.results}</span>
                  </div>
                )}
              </div>
            )}

            {note.attachments.length > 0 && (
              <div className="flex flex-col gap-2">
                {note.attachments.map((att) => (
                  <figure
                    key={att.id}
                    className="rounded-lg border border-slate-200 bg-white overflow-hidden"
                  >
                    <img
                      src={att.dataUrl}
                      alt={att.label}
                      className="w-full h-36 object-contain bg-white"
                    />
                    <figcaption className="px-2.5 py-1 bg-slate-50 border-t border-slate-200 text-[10px] font-mono text-slate-600 flex items-center justify-between">
                      <span className="truncate">{att.label}</span>
                      <a
                        href={att.dataUrl}
                        download={`${att.label.replace(/[^a-z0-9]+/gi, '_')}.png`}
                        className="inline-flex items-center gap-0.5 text-[#1d5bbf] hover:underline shrink-0 ml-2"
                      >
                        <Download className="w-2.5 h-2.5" />
                        <span>PNG</span>
                      </a>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}

            {note.references.length > 0 && (
              <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                <strong className="text-slate-700">Refs:</strong> {note.references.join(' · ')}
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
};
