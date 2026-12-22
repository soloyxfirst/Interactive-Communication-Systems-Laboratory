import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  SlidersHorizontal,
  Boxes,
  Upload,
} from 'lucide-react';
import { LAB_BLOCK_CATALOG, LAB_CATALOG_LIST, LAB_CATEGORIES } from '../../lab/catalog';
import type { LabBlockCategory, LabBlockKind, LabNode, LabParamValue } from '../../lab/types';
import { NumericSliderControl } from '../NumericSliderControl';

interface LabSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: 'library' | 'parameters';
  onChangeTab: (tab: 'library' | 'parameters') => void;
  selectedNode: LabNode | null;
  onAddBlock: (kind: LabBlockKind) => void;
  onUpdateNodeParam: (nodeId: string, key: string, value: LabParamValue) => void;
  onUpdateNodeLabel: (nodeId: string, label: string) => void;
  onUploadAudio: (nodeId: string, file: File) => Promise<void>;
  onApplyParameters: () => void;
}

export const LabSidebar: React.FC<LabSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  activeTab,
  onChangeTab,
  selectedNode,
  onAddBlock,
  onUpdateNodeParam,
  onUpdateNodeLabel,
  onUploadAudio,
  onApplyParameters,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [openCategories, setOpenCategories] = useState<Record<LabBlockCategory, boolean>>({
    sources: true,
    processing: true,
    sampling: true,
    modulation: true,
    'digital-mod': true,
    'digital-demod': true,
    demodulation: false,
    channel: false,
    measurement: true,
  });
  const [audioStatus, setAudioStatus] = useState<string | null>(null);

  const filteredByCategory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const map: Record<LabBlockCategory, typeof LAB_CATALOG_LIST> = {
      sources: [],
      processing: [],
      sampling: [],
      modulation: [],
      'digital-mod': [],
      'digital-demod': [],
      demodulation: [],
      channel: [],
      measurement: [],
    };
    for (const def of LAB_CATALOG_LIST) {
      if (
        !q ||
        def.name.toLowerCase().includes(q) ||
        def.shortName.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q)
      ) {
        map[def.category].push(def);
      }
    }
    return map;
  }, [searchQuery]);

  const toggleCategory = (cat: LabBlockCategory) => {
    setOpenCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  if (collapsed) {
    return (
      <aside className="bg-white border border-slate-200 rounded-xl shadow-sm p-2 flex flex-col items-center gap-3 w-12 shrink-0">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand sidebar"
          aria-label="Expand sidebar"
          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-[#163458]"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            onChangeTab('parameters');
            onToggleCollapse();
          }}
          title="Parameters"
          aria-label="Open Parameters panel"
          className={`p-1.5 rounded-lg border ${
            activeTab === 'parameters'
              ? 'border-[#1d5bbf] bg-[#edf4ff] text-[#163458]'
              : 'border-slate-200 text-slate-500 hover:bg-slate-50'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            onChangeTab('library');
            onToggleCollapse();
          }}
          title="Component Library"
          aria-label="Open Component Library"
          className={`p-1.5 rounded-lg border ${
            activeTab === 'library'
              ? 'border-[#1d5bbf] bg-[#edf4ff] text-[#163458]'
              : 'border-slate-200 text-slate-500 hover:bg-slate-50'
          }`}
        >
          <Boxes className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  const selectedDef = selectedNode ? LAB_BLOCK_CATALOG[selectedNode.kind] : null;

  return (
    <aside
      data-testid="lab-sidebar"
      className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col w-full lg:w-[296px] shrink-0 overflow-hidden"
    >
      {/* Sidebar Header + Collapse */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5 flex-1 mr-2">
          <button
            type="button"
            onClick={() => onChangeTab('parameters')}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activeTab === 'parameters'
                ? 'bg-[#163458] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Parameters</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('library')}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activeTab === 'library'
                ? 'bg-[#163458] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>Library</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse sidebar"
          aria-label="Collapse sidebar"
          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-[#163458]"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Parameters Tab */}
      {activeTab === 'parameters' && (
        <div className="p-3.5 flex-1 overflow-y-auto space-y-4">
          {!selectedNode || !selectedDef ? (
            <div className="border border-dashed border-slate-200 rounded-lg p-4 text-center space-y-2 bg-slate-50/50">
              <SlidersHorizontal className="w-6 h-6 mx-auto text-slate-400" />
              <div className="text-xs font-semibold text-slate-700">No Block Selected</div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Click any block on the workspace canvas to configure its exact mathematical parameters, or switch to{' '}
                <button
                  type="button"
                  onClick={() => onChangeTab('library')}
                  className="text-[#1d5bbf] font-semibold underline"
                >
                  Library
                </button>{' '}
                to add components.
              </p>
            </div>
          ) : (
            <>
              <div className="border border-slate-200 rounded-lg p-3 bg-[#f8fbff] space-y-1.5">
                <div className="text-[11px] uppercase tracking-wider font-semibold text-[#1d5bbf]">
                  {selectedDef.name}
                </div>
                <input
                  type="text"
                  aria-label="Block Label"
                  value={selectedNode.label}
                  onChange={(e) => onUpdateNodeLabel(selectedNode.id, e.target.value)}
                  className="w-full px-2 py-1 text-sm font-semibold text-[#163458] bg-white border border-slate-200 rounded focus:outline-none focus:border-[#1d5bbf]"
                />
                <div className="font-mono text-[11px] text-slate-600 pt-0.5 break-words">
                  {selectedDef.formula}
                </div>
              </div>

              <div className="space-y-3.5">
                {selectedDef.paramSchema.map((schema) => {
                  const val = selectedNode.params[schema.key] ?? selectedDef.defaultParams[schema.key];
                  const inputId = `param-${selectedNode.id}-${schema.key}`;

                  if (schema.type === 'range') {
                    const numVal = typeof val === 'number' ? val : Number(val) || 0;
                    return (
                      <NumericSliderControl
                        key={schema.key}
                        id={inputId}
                        label={schema.label}
                        value={numVal}
                        min={schema.min ?? 0}
                        max={schema.max ?? 100}
                        step={schema.step ?? 1}
                        unit={schema.unit ?? ''}
                        onChange={(v) => onUpdateNodeParam(selectedNode.id, schema.key, v)}
                      />
                    );
                  }

                  if (schema.type === 'select') {
                    return (
                      <div key={schema.key} className="space-y-1">
                        <label htmlFor={inputId} className="block text-xs font-medium text-slate-700">
                          {schema.label}
                        </label>
                        <select
                          id={inputId}
                          value={String(val ?? '')}
                          onChange={(e) => onUpdateNodeParam(selectedNode.id, schema.key, e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-[#1d5bbf]"
                        >
                          {schema.options?.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  }

                  if (schema.type === 'boolean') {
                    const checked = Boolean(val);
                    return (
                      <label
                        key={schema.key}
                        htmlFor={inputId}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50/60 cursor-pointer text-xs font-medium text-slate-700"
                      >
                        <span>{schema.label}</span>
                        <input
                          id={inputId}
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => onUpdateNodeParam(selectedNode.id, schema.key, e.target.checked)}
                          className="w-4 h-4 accent-[#1d5bbf]"
                        />
                      </label>
                    );
                  }

                  if (schema.type === 'text') {
                    return (
                      <div key={schema.key} className="space-y-1">
                        <label htmlFor={inputId} className="block text-xs font-medium text-slate-700">
                          {schema.label}
                        </label>
                        <input
                          id={inputId}
                          type="text"
                          value={String(val ?? '')}
                          onChange={(e) => onUpdateNodeParam(selectedNode.id, schema.key, e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-[#1d5bbf]"
                        />
                        {schema.help && <p className="text-[11px] text-slate-500">{schema.help}</p>}
                      </div>
                    );
                  }

                  if (schema.type === 'audio-upload') {
                    return (
                      <div key={schema.key} className="space-y-1.5">
                        <div className="text-xs font-medium text-slate-700">{schema.label}</div>
                        <label className="flex items-center justify-center gap-1.5 px-3 py-2 border border-dashed border-[#1d5bbf]/50 rounded-lg bg-[#f4f8ff] text-xs font-medium text-[#163458] cursor-pointer hover:bg-[#e8f1ff]">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{selectedNode.customAudioName ? 'Replace Audio' : 'Choose Audio File'}</span>
                          <input
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                setAudioStatus('Decoding audio...');
                                await onUploadAudio(selectedNode.id, file);
                                setAudioStatus(`Loaded ${file.name}`);
                              } catch {
                                setAudioStatus('Could not decode audio file');
                              }
                            }}
                          />
                        </label>
                        {(selectedNode.customAudioName || audioStatus) && (
                          <p className="text-[11px] text-slate-500 truncate">
                            {audioStatus ?? `Active: ${selectedNode.customAudioName}`}
                          </p>
                        )}
                      </div>
                    );
                  }

                  return null;
                })}
              </div>

              <button
                type="button"
                onClick={onApplyParameters}
                className="w-full py-2 px-3 rounded-lg border border-[#163458] bg-white text-[#163458] text-xs font-semibold hover:bg-[#163458] hover:text-white transition-colors"
              >
                Apply Parameters
              </button>
            </>
          )}
        </div>
      )}

      {/* Component Library Tab */}
      {activeTab === 'library' && (
        <div className="flex flex-col flex-1 overflow-hidden">
          <div className="p-3 border-b border-slate-100">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search component library"
                placeholder={`Search ${LAB_CATALOG_LIST.length} DSP blocks...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#1d5bbf]"
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">
              Drag onto workspace or click <span className="font-semibold text-slate-700">+</span> to place.
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2 max-h-[540px]">
            {LAB_CATEGORIES.map((cat) => {
              const items = filteredByCategory[cat.id];
              if (items.length === 0) return null;
              const isOpen = searchQuery.trim().length > 0 || openCategories[cat.id];
              return (
                <div key={cat.id} className="border border-slate-200 rounded-lg overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleCategory(cat.id)}
                    className="w-full px-2.5 py-2 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-left"
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#163458]">{cat.title}</div>
                      <div className="text-[10px] text-slate-500">{cat.subtitle}</div>
                    </div>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-500 transition-transform ${
                        isOpen ? 'rotate-0' : '-rotate-90'
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="p-1.5 grid grid-cols-1 gap-1 bg-white">
                      {items.map((def) => (
                        <button
                          key={def.kind}
                          type="button"
                          draggable
                          data-testid={`lib-block-${def.kind}`}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/x-lab-block', def.kind);
                            e.dataTransfer.effectAllowed = 'copy';
                          }}
                          onClick={() => onAddBlock(def.kind)}
                          title={def.description}
                          className="group w-full px-2.5 py-1.5 rounded-md border border-slate-100 hover:border-[#1d5bbf]/50 hover:bg-[#f4f8ff] flex items-center justify-between text-left transition-colors cursor-grab active:cursor-grabbing"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="text-xs font-medium text-slate-800 group-hover:text-[#163458] truncate">
                              {def.name}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
                              {def.inputs.length} in · {def.outputs.length} out
                            </div>
                          </div>
                          <span className="p-1 rounded bg-slate-100 group-hover:bg-[#1d5bbf] group-hover:text-white text-slate-600 shrink-0 transition-colors">
                            <Plus className="w-3 h-3" />
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
};
