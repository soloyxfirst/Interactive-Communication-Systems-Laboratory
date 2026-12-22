import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BookmarkPlus,
  Check,
  Download,
  FileSpreadsheet,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { renderSignalPngDataUrl } from '../../dsp/exportUtils';
import type { LabComputedWire } from '../../lab/types';
import { loadStructuredNotes, saveStructuredNotes, type StructuredNote } from '../../types/notes';
import { MathTex } from '../MathTex';
import { BinarySequenceStrip, ConstellationPlot, EyeDiagramPlot } from '../charts/DigitalPlots';
import { FrequencyDomainPlot } from '../charts/FrequencyDomainPlot';
import { TimeDomainPlot } from '../charts/TimeDomainPlot';

interface LabSignalInspectorProps {
  computedWire: LabComputedWire | null;
  docked: boolean;
  onToggleDock: () => void;
  onClose: () => void;
  onDeleteWire: (wireId: string) => void;
}

export const LabSignalInspector: React.FC<LabSignalInspectorProps> = ({
  computedWire,
  docked,
  onToggleDock,
  onClose,
  onDeleteWire,
}) => {
  const [domainTab, setDomainTab] = useState<'both' | 'time' | 'frequency' | 'digital'>('both');
  const [paused, setPaused] = useState(false);
  const [frozenWire, setFrozenWire] = useState<LabComputedWire | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!computedWire) {
      setFrozenWire(null);
      return;
    }
    if (paused && frozenWire && frozenWire.wire.id !== computedWire.wire.id) {
      setFrozenWire(computedWire);
      setPaused(false);
    }
  }, [computedWire, frozenWire, paused]);

  const activeData = paused && frozenWire ? frozenWire : computedWire;
  if (!activeData) return null;

  const { wire, signal, stats, sourceNodeLabel, targetNodeLabel, sourcePortLabel, targetPortLabel } =
    activeData;

  const hasDigitalExtras = Boolean(
    signal.binaryBits?.length ||
      signal.iqConstellation?.length ||
      signal.eyeTraces?.length ||
      signal.quantizationInfo ||
      signal.samplingInfo
  );

  const handleTogglePause = () => {
    if (!paused) {
      setFrozenWire(activeData);
      setPaused(true);
    } else {
      setFrozenWire(null);
      setPaused(false);
    }
  };

  const handleSaveToNotes = () => {
    const pngUrl = renderSignalPngDataUrl(signal);
    const notes = loadStructuredNotes();
    const newNote: StructuredNote = {
      id: `note-lab-${Date.now()}`,
      title: `Lab Probe: ${sourceNodeLabel} → ${targetNodeLabel}`,
      category: 'Signal Observation',
      body: `Captured live signal from the Interactive Signal Flow Laboratory on wire ${sourcePortLabel} → ${targetPortLabel}. Domain type: ${signal.signalDomainType ?? signal.metadata.domainHint}.`,
      equations: [signal.metadata.equation],
      parameters: {
        Source: sourceNodeLabel,
        Target: targetNodeLabel,
        'Vpk (V)': stats.peakV.toFixed(2),
        'Vrms (V)': stats.rmsV.toFixed(2),
        'f_dom (Hz)': stats.dominantFreqHz.toFixed(1),
        'f_s (Hz)': stats.fs,
        ...(signal.ber !== undefined ? { 'BER (%)': (signal.ber * 100).toFixed(2) } : {}),
        ...(signal.quantizationInfo ? { 'SQNR (dB)': signal.quantizationInfo.sqnrDb.toFixed(1) } : {}),
      },
      observations: `Peak amplitude ${stats.peakV.toFixed(2)} V, RMS ${stats.rmsV.toFixed(2)} V, occupied bandwidth ${stats.occupiedBandwidthHz.toFixed(0)} Hz.`,
      results: signal.samplingInfo?.isAliased
        ? `Aliasing warning: f_s (${signal.samplingInfo.sampleRateHz} Hz) ≤ 2f_max (${Math.round(signal.samplingInfo.nyquistHz)} Hz).`
        : 'Signal captured cleanly for NotebookLM export.',
      references: ['Interactive Signal Flow Laboratory'],
      attachments: pngUrl
        ? [
            {
              id: `att-${Date.now()}`,
              label: `${signal.metadata.label} waveform`,
              dataUrl: pngUrl,
              kind: 'waveform',
            },
          ]
        : [],
      interactiveSource: {
        module: 'Signal Flow Lab',
        signalLabel: signal.metadata.label,
        interactionSummary: `Wire probe inspecting live DSP chain between ${sourceNodeLabel} and ${targetNodeLabel}.`,
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saveStructuredNotes([newNote, ...notes]);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleExportCsv = () => {
    const lines = ['time_s,amplitude_V'];
    for (let i = 0; i < signal.samples.length; i++) {
      lines.push(`${signal.time[i].toFixed(8)},${signal.samples[i].toFixed(6)}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `signal-${sourceNodeLabel.replace(/\W+/g, '_')}-to-${targetNodeLabel.replace(/\W+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPng = () => {
    const container = containerRef.current;
    if (!container) return;
    const canvases = Array.from(container.querySelectorAll('canvas'));
    if (canvases.length === 0) return;

    const width = Math.max(...canvases.map((c) => c.width));
    const headerH = 56;
    const gap = 12;
    const totalH = headerH + canvases.reduce((sum, c) => sum + c.height + gap, 0);

    const out = document.createElement('canvas');
    out.width = width;
    out.height = totalH;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, totalH);
    ctx.fillStyle = '#163458';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(
      `Signal Probe: ${sourceNodeLabel} (${sourcePortLabel}) → ${targetNodeLabel} (${targetPortLabel})`,
      16,
      24
    );
    ctx.fillStyle = '#475569';
    ctx.font = '13px monospace';
    ctx.fillText(
      `Vpk=${stats.peakV.toFixed(2)}V | Vrms=${stats.rmsV.toFixed(2)}V | f=${stats.dominantFreqHz.toFixed(1)}Hz | fs=${(stats.fs / 1000).toFixed(0)}kHz`,
      16,
      44
    );

    let y = headerH;
    for (const c of canvases) {
      ctx.drawImage(c, 0, y);
      y += c.height + gap;
    }

    const link = document.createElement('a');
    link.href = out.toDataURL('image/png');
    link.download = `waveform-${sourceNodeLabel.replace(/\W+/g, '_')}.png`;
    link.click();
  };

  return (
    <section
      ref={containerRef}
      data-testid="signal-inspector"
      aria-label="Wire Signal Inspection Window"
      className={
        docked
          ? 'bg-white border border-[#1d5bbf]/30 rounded-xl shadow-sm overflow-hidden'
          : 'fixed bottom-4 right-4 z-40 w-[min(92vw,780px)] max-h-[82vh] overflow-y-auto bg-white border-2 border-[#1d5bbf]/40 rounded-xl shadow-2xl'
      }
    >
      {/* Inspector Header */}
      <div className="px-4 py-2.5 bg-[#f4f8ff] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-4 h-4 text-[#1d5bbf] shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#163458] truncate">
                Wire Probe: {sourceNodeLabel} ({sourcePortLabel}) → {targetNodeLabel} ({targetPortLabel})
              </span>
              {signal.signalDomainType && (
                <span className="px-1.5 py-0.5 rounded bg-[#163458]/10 text-[#163458] font-mono text-[10px] font-semibold uppercase">
                  {signal.signalDomainType}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-700 mt-0.5 truncate">
              <MathTex math={signal.metadata.equation} autoConvert />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 text-xs">
            {(
              [
                { id: 'both', label: 'Both' },
                { id: 'time', label: 'Time' },
                { id: 'frequency', label: 'Spectrum' },
                ...(hasDigitalExtras ? [{ id: 'digital', label: 'Digital' }] : []),
              ] as Array<{ id: 'both' | 'time' | 'frequency' | 'digital'; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDomainTab(opt.id)}
                className={`px-2 py-0.5 rounded font-medium transition-colors ${
                  domainTab === opt.id
                    ? 'bg-[#163458] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSaveToNotes}
            className={`px-2 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors ${
              savedNotice
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-[#1d5bbf]/40 bg-[#eef5ff] text-[#163458] hover:bg-[#dcebff]'
            }`}
          >
            {savedNotice ? <Check className="w-3 h-3" /> : <BookmarkPlus className="w-3 h-3" />}
            <span>{savedNotice ? 'Saved' : 'Save Note'}</span>
          </button>

          <button
            type="button"
            onClick={handleTogglePause}
            className={`px-2 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors ${
              paused
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportPng}
            title="Export Graph as PNG"
            className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            <span>PNG</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            title="Export Samples as CSV"
            className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1"
          >
            <FileSpreadsheet className="w-3 h-3" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => onDeleteWire(wire.id)}
            title="Disconnect Wire"
            className="px-2 py-1 rounded-lg border border-red-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50 flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={onToggleDock}
            title={docked ? 'Float inspector window' : 'Dock inspector panel'}
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            {docked ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close signal inspector"
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Telemetry Summary Strip */}
      <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Amplitude (Pk)</div>
          <div data-testid="inspector-peak-v" className="font-mono font-bold text-[#163458] tabular-nums">
            {stats.peakV.toFixed(2)} V
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Vpp</div>
          <div className="font-mono font-semibold text-slate-800 tabular-nums">
            {stats.peakToPeakV.toFixed(2)} V
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-500">RMS</div>
          <div className="font-mono font-semibold text-slate-800 tabular-nums">
            {stats.rmsV.toFixed(2)} V
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Frequency</div>
          <div data-testid="inspector-freq-hz" className="font-mono font-bold text-[#1d5bbf] tabular-nums">
            {stats.dominantFreqHz.toFixed(1)} Hz
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Phase</div>
          <div className="font-mono font-semibold text-slate-800 tabular-nums">
            {stats.dominantPhaseDeg.toFixed(1)}°
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-500">DC Offset</div>
          <div className="font-mono font-semibold text-slate-800 tabular-nums">
            {stats.dcOffsetV.toFixed(2)} V
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Signal Type</div>
          <div className="font-semibold text-slate-800 truncate">{signal.signalDomainType ?? stats.signalTypeLabel}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Sampling</div>
          <div className="font-mono font-semibold text-slate-800 tabular-nums">
            {(stats.fs / 1000).toFixed(0)} kHz
          </div>
        </div>
      </div>

      {/* Digital Metrics Banner (Sampling / Quantization) */}
      {(signal.samplingInfo || signal.quantizationInfo) && (
        <div className="px-4 py-2 bg-[#fafcfe] border-b border-slate-200 flex flex-wrap items-center gap-4 text-xs font-mono">
          {signal.samplingInfo && (
            <>
              <span className="text-slate-700">
                <MathTex math={`f_s = ${signal.samplingInfo.sampleRateHz}\\,\\text{Hz}`} />
              </span>
              <span className="text-slate-700">
                <MathTex math={`T_s = ${(signal.samplingInfo.samplePeriodSec * 1000).toFixed(3)}\\,\\text{ms}`} />
              </span>
              <span className="text-slate-700">
                <MathTex math={`2f_{\\max} \\approx ${Math.round(signal.samplingInfo.nyquistHz)}\\,\\text{Hz}`} />
              </span>
              <span className={signal.samplingInfo.isAliased ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                {signal.samplingInfo.isAliased ? 'Aliasing Risk' : 'Nyquist Satisfied'}
              </span>
            </>
          )}
          {signal.quantizationInfo && (
            <>
              <span className="text-slate-700">
                <MathTex math={`n = ${signal.quantizationInfo.bits},\\; L = ${signal.quantizationInfo.levels}`} />
              </span>
              <span className="text-slate-700">
                <MathTex math={`\\Delta = ${signal.quantizationInfo.stepSize.toFixed(3)}\\,\\text{V}`} />
              </span>
              <span className="text-[#1d5bbf] font-semibold">
                <MathTex math={`\\text{SQNR} = ${signal.quantizationInfo.sqnrDb.toFixed(1)}\\,\\text{dB}`} />
              </span>
              <span className="text-slate-500">
                (Theory: {signal.quantizationInfo.theoreticalSqnrDb.toFixed(1)} dB)
              </span>
            </>
          )}
        </div>
      )}

      {/* Binary Sequence Strip */}
      {signal.binaryBits && signal.binaryBits.length > 0 && (
        <div className="px-4 pt-3">
          <BinarySequenceStrip
            txBits={signal.binaryBits}
            rxBits={signal.recoveredBits}
            title={signal.recoveredBits ? 'Recovered Bit Stream' : 'Binary Sequence'}
            ber={signal.ber}
            ser={signal.ser}
          />
        </div>
      )}

      {/* Waveforms / Constellation / Eye */}
      <div
        className={`p-4 grid gap-4 ${
          domainTab === 'both' || domainTab === 'digital' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {(domainTab === 'both' || domainTab === 'time') && (
          <div className="border border-slate-200 rounded-lg p-3 bg-white">
            <div className="text-xs font-bold text-[#163458] mb-2">Time-Domain Waveform</div>
            <TimeDomainPlot signal={signal} heightClass="h-52" />
          </div>
        )}
        {(domainTab === 'both' || domainTab === 'frequency') && (
          <div className="border border-slate-200 rounded-lg p-3 bg-white">
            <div className="text-xs font-bold text-[#163458] mb-2">Frequency-Domain Spectrum</div>
            <FrequencyDomainPlot signal={signal} heightClass="h-52" />
          </div>
        )}
        {(domainTab === 'digital' || (domainTab === 'both' && hasDigitalExtras && signal.iqConstellation?.length)) &&
          signal.iqConstellation &&
          signal.iqConstellation.length > 0 && (
            <div className="border border-slate-200 rounded-lg p-3 bg-white">
              <div className="text-xs font-bold text-[#163458] mb-2">Constellation Diagram (I / Q)</div>
              <ConstellationPlot points={signal.iqConstellation} heightClass="h-48" />
            </div>
          )}
        {(domainTab === 'digital' || (domainTab === 'both' && hasDigitalExtras && signal.eyeTraces?.length)) &&
          signal.eyeTraces &&
          signal.eyeTraces.length > 0 && (
            <div className="border border-slate-200 rounded-lg p-3 bg-white">
              <div className="text-xs font-bold text-[#163458] mb-2">Eye Diagram (2 Symbol Periods)</div>
              <EyeDiagramPlot traces={signal.eyeTraces} heightClass="h-48" />
            </div>
          )}
        {signal.quantizationInfo?.errorSamples && (
          <div className="border border-slate-200 rounded-lg p-3 bg-white lg:col-span-2">
            <div className="text-xs font-bold text-[#163458] mb-2">
              Quantization Error e(t) = x(t) − x_q(t)
            </div>
            <TimeDomainPlot
              signal={{
                samples: signal.quantizationInfo.errorSamples,
                time: signal.time,
                fs: signal.fs,
                metadata: {
                  id: `${signal.metadata.id}_qerr`,
                  label: 'Quantization Error',
                  equation: 'e(t) = x(t) - x_q(t)',
                  units: 'V',
                  domainHint: 'noise',
                },
              }}
              heightClass="h-40"
            />
          </div>
        )}
      </div>
    </section>
  );
};

