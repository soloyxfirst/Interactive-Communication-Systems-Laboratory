import JSZip from 'jszip';
import type { SignalData, SimulationResult } from './types';
import type { StructuredNote } from '../types/notes';
import { STUDY_CONCEPTS } from '../data/studyConcepts';

/** Triggers a clean browser file download without using window.open. */
export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Exports an existing canvas element as a labeled high-DPI PNG image with metadata footer. */
export function exportCanvasAsPng(
  sourceCanvas: HTMLCanvasElement,
  filename: string,
  meta?: {
    title?: string;
    subtitle?: string;
    equation?: string;
    units?: string;
  }
): void {
  const padTop = meta?.title ? 46 : 16;
  const padBottom = meta?.equation || meta?.units ? 34 : 16;
  const out = document.createElement('canvas');
  out.width = sourceCanvas.width;
  out.height = sourceCanvas.height + padTop + padBottom;
  const ctx = out.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);

  if (meta?.title) {
    ctx.fillStyle = '#163458';
    ctx.font = 'bold 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(meta.title, 18, 22);
    if (meta.subtitle) {
      ctx.fillStyle = '#475569';
      ctx.font = '12px "IBM Plex Mono", monospace';
      ctx.fillText(meta.subtitle, 18, 39);
    }
  }

  ctx.drawImage(sourceCanvas, 0, padTop);

  if (meta?.equation || meta?.units) {
    ctx.fillStyle = '#64748b';
    ctx.font = '12px "IBM Plex Mono", monospace';
    const footer = [meta.equation, meta.units ? `Units: ${meta.units}` : ''].filter(Boolean).join('   |   ');
    ctx.fillText(footer, 18, out.height - 12);
  }

  out.toBlob((blob) => {
    if (blob) triggerDownload(blob, filename.endsWith('.png') ? filename : `${filename}.png`);
  }, 'image/png');
}

/** Exports an array of signal rows to CSV with clear headers and units. */
export function exportSignalAsCsv(
  signal: SignalData,
  filename: string,
  extraColumns?: Record<string, ArrayLike<number>>
): void {
  const extraKeys = extraColumns ? Object.keys(extraColumns) : [];
  const header = [
    'sample_index',
    'time_sec',
    `value_${signal.metadata.units.replace(/\s+/g, '_')}`,
    ...(signal.referenceSamples ? ['reference_value'] : []),
    ...extraKeys,
  ].join(',');

  const lines = [header];
  const n = signal.samples.length;
  for (let i = 0; i < n; i++) {
    const row = [
      String(i),
      (signal.time[i] ?? i / signal.fs).toExponential(6),
      signal.samples[i].toPrecision(7),
      ...(signal.referenceSamples ? [signal.referenceSamples[i].toPrecision(7)] : []),
      ...extraKeys.map((k) => Number(extraColumns![k][i] ?? 0).toPrecision(7)),
    ];
    lines.push(row.join(','));
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

/** Exports generic tabular rows as CSV. */
export function exportTableAsCsv(
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string
): void {
  const escapeCell = (val: string | number) => {
    const s = String(val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  triggerDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    filename.endsWith('.csv') ? filename : `${filename}.csv`
  );
}

/**
 * Generates a real PNG data URL of a waveform for embedding in Notes and NotebookLM export packages.
 */
export function renderSignalPngDataUrl(signal: SignalData, width = 820, height = 280): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const padL = 56;
  const padR = 20;
  const padT = 36;
  const padB = 40;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < signal.samples.length; i++) {
    const v = signal.samples[i];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (!Number.isFinite(minV) || !Number.isFinite(maxV) || minV === maxV) {
    minV = -1;
    maxV = 1;
  }
  const span = Math.max(0.2, maxV - minV);
  minV -= span * 0.12;
  maxV += span * 0.12;

  ctx.fillStyle = '#163458';
  ctx.font = 'bold 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(signal.metadata.label, padL, 20);
  ctx.fillStyle = '#475569';
  ctx.font = '11px "IBM Plex Mono", monospace';
  ctx.fillText(`fs=${signal.fs} Hz | N=${signal.samples.length}`, width - 220, 20);

  // Grid
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.font = '10px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let g = 0; g <= 4; g++) {
    const y = padT + (g / 4) * plotH;
    const val = maxV - (g / 4) * (maxV - minV);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();
    ctx.fillText(val.toFixed(2), padL - 6, y);
  }

  // Waveform
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const limit = Math.min(signal.samples.length, 600);
  for (let i = 0; i < limit; i++) {
    const x = padL + (i / Math.max(1, limit - 1)) * plotW;
    const y = padT + ((maxV - signal.samples[i]) / (maxV - minV)) * plotH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(padL, padT, plotW, plotH);

  // Axis labels
  ctx.textAlign = 'center';
  ctx.fillStyle = '#334155';
  const tEndMs = ((signal.time[limit - 1] ?? (limit - 1) / signal.fs) * 1000).toFixed(1);
  ctx.fillText(`Time (0 to ${tEndMs} ms) — ${signal.metadata.equation}`, padL + plotW / 2, height - 14);

  return canvas.toDataURL('image/png');
}

export interface NotebookLmAudioMeta {
  fileName: string;
  format: string;
  durationSec: number;
  sampleRateHz: number;
  channels: number;
  experimentName: string;
  relatedNotes: string;
  classification: 'original-uploaded-audio' | 'prepared-audio-summary';
}

export interface NotebookLmVideoMeta {
  fileName: string;
  format: string;
  durationSec: number;
  width?: number;
  height?: number;
  sizeBytes: number;
  classification: 'video-recording';
}

export interface NotebookLmExportOptions {
  sim: SimulationResult;
  notes: StructuredNote[];
  audioMeta?: NotebookLmAudioMeta;
  videoMeta?: NotebookLmVideoMeta;
  experimentTitle?: string;
}

export interface NotebookLmManifest {
  packageVersion: string;
  generatedAt: string;
  experimentTitle: string;
  notebookLmCompatibilityNote: string;
  categories: {
    theory: string[];
    formulas: string[];
    labNotes: string[];
    interactiveNotes: Array<{
      id: string;
      title: string;
      module: string;
      interactionSummary: string;
      staticFiles: string[];
      note: string;
    }>;
    waveforms: string[];
    audioRecordings: NotebookLmAudioMeta[];
    videoRecordings: NotebookLmVideoMeta[];
    experimentParameters: string[];
    simulationResults: string[];
    diagrams: string[];
    observations: string[];
  };
}

/**
 * Builds and downloads a structured NotebookLM-ready ZIP package classifying all 11 categories,
 * including Markdown notes, CSV signal traces, PNG waveform images, audio/video metadata,
 * honest static descriptions for interactive notes, and `manifest.json`.
 */
export async function exportNotebookLmPackage(opts: NotebookLmExportOptions): Promise<NotebookLmManifest> {
  const zip = new JSZip();
  const timestamp = new Date().toISOString();
  const expTitle = opts.experimentTitle ?? `${opts.sim.params.modulationType} Communication Systems Experiment`;

  const theoryFiles: string[] = ['01_theory/course_concepts.md'];
  const formulaFiles: string[] = ['02_formulas/equations_reference.md'];
  const labNoteFiles: string[] = [];
  const waveformFiles: string[] = [];
  const paramFiles: string[] = ['08_parameters/experiment_parameters.json', '08_parameters/experiment_parameters.csv'];
  const resultFiles: string[] = ['09_results/simulation_metrics.json', '09_results/simulation_metrics.csv'];
  const diagramFiles: string[] = ['10_diagrams/block_diagram_topology.md'];
  const observationFiles: string[] = ['11_observations/all_observations.md'];
  const interactiveManifest: NotebookLmManifest['categories']['interactiveNotes'] = [];

  // 1. Theory
  const theoryMd = [
    `# Communication Systems — Theory Summary`,
    `Generated: ${timestamp}`,
    '',
    ...STUDY_CONCEPTS.map(
      (c) => `## ${c.order}. ${c.title} (${c.category})\n\n${c.explanation}\n\n**Physical Meaning:** ${c.physicalMeaning}\n\n**Engineering Application:** ${c.engineeringApplication}\n`
    ),
  ].join('\n');
  zip.file('01_theory/course_concepts.md', theoryMd);

  // 2. Formulas
  const formulasMd = [
    `# Mathematical Formulas (LaTeX Reference)`,
    '',
    ...STUDY_CONCEPTS.map((c) => `- **${c.title}**: \`${c.mathDefinition}\``),
    '',
    `## Active Simulation Equations`,
    ...Object.values(opts.sim.signals).map((s) => `- **${s.metadata.label}**: \`${s.metadata.equation}\``),
  ].join('\n');
  zip.file('02_formulas/equations_reference.md', formulasMd);

  // 3. Structured Lab Notes + 4. Interactive Notes classification
  const obsLines: string[] = ['# Lab Observations & Key Results', ''];
  for (const note of opts.notes) {
    const safeSlug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 42);
    const mdPath = `03_lab_notes/${safeSlug}_${note.id.slice(-4)}.md`;
    labNoteFiles.push(mdPath);

    const staticFiles: string[] = [];
    note.attachments.forEach((att, idx) => {
      if (att.dataUrl.startsWith('data:image/png;base64,')) {
        const b64 = att.dataUrl.replace('data:image/png;base64,', '');
        const attPath = `05_waveforms/${safeSlug}_attachment_${idx + 1}.png`;
        zip.file(attPath, b64, { base64: true });
        waveformFiles.push(attPath);
        staticFiles.push(attPath);
      }
    });

    const noteMd = [
      `# ${note.title}`,
      `- **Category:** ${note.category}`,
      `- **Updated:** ${note.updatedAt}`,
      note.interactiveSource ? `- **Classification:** Interactive Note (Exported as static summary + parameters + snapshots; NotebookLM does not execute live interactive controls)` : `- **Classification:** Standard Lab Note`,
      '',
      '## Content',
      note.body,
      '',
      note.equations.length > 0 ? '## Equations\n' + note.equations.map((eq) => `$$${eq}$$`).join('\n\n') + '\n' : '',
      Object.keys(note.parameters).length > 0
        ? '## Parameters\n' + Object.entries(note.parameters).map(([k, v]) => `- **${k}:** ${v}`).join('\n') + '\n'
        : '',
      note.observations ? `## Observations\n${note.observations}\n` : '',
      note.results ? `## Results\n${note.results}\n` : '',
      note.references.length > 0 ? '## References\n' + note.references.map((r) => `- ${r}`).join('\n') + '\n' : '',
    ].join('\n');

    zip.file(mdPath, noteMd);
    if (note.observations || note.results) {
      obsLines.push(`## ${note.title} (${note.category})`);
      if (note.observations) obsLines.push(`- **Observation:** ${note.observations}`);
      if (note.results) obsLines.push(`- **Result:** ${note.results}`);
      obsLines.push('');
    }

    if (note.interactiveSource) {
      interactiveManifest.push({
        id: note.id,
        title: note.title,
        module: note.interactiveSource.module,
        interactionSummary: note.interactiveSource.interactionSummary,
        staticFiles: [mdPath, ...staticFiles],
        note: 'NotebookLM cannot replay live interactive controls. Use the exported Markdown, parameter table, formulas, and PNG/CSV snapshots.',
      });
    }
  }
  zip.file('11_observations/all_observations.md', obsLines.join('\n'));

  // 5. Key Waveforms (PNG + CSV)
  const keySignals = ['m_raw', 's_mod', 'r_received', 'm_recovered'].filter((id) => Boolean(opts.sim.signals[id]));
  for (const sigId of keySignals) {
    const sig = opts.sim.signals[sigId];
    const pngUrl = renderSignalPngDataUrl(sig);
    if (pngUrl.startsWith('data:image/png;base64,')) {
      const p = `05_waveforms/${sigId}.png`;
      zip.file(p, pngUrl.replace('data:image/png;base64,', ''), { base64: true });
      waveformFiles.push(p);
    }
    const csvPath = `05_waveforms/${sigId}.csv`;
    const csvLines = ['index,time_sec,value'];
    const limit = Math.min(sig.samples.length, 1024);
    for (let i = 0; i < limit; i++) {
      csvLines.push(`${i},${sig.time[i].toExponential(5)},${sig.samples[i].toPrecision(6)}`);
    }
    zip.file(csvPath, csvLines.join('\n'));
    waveformFiles.push(csvPath);
  }

  // 6 & 7. Audio and Video metadata classification
  const audioRecordings: NotebookLmAudioMeta[] = opts.audioMeta ? [opts.audioMeta] : [];
  const videoRecordings: NotebookLmVideoMeta[] = opts.videoMeta ? [opts.videoMeta] : [];
  zip.file(
    '06_audio_metadata/audio_recordings_manifest.json',
    JSON.stringify(
      {
        note: 'Separates original uploaded audio metadata from prepared summaries.',
        recordings: audioRecordings,
      },
      null,
      2
    )
  );
  zip.file('07_video_metadata/video_recordings_manifest.json', JSON.stringify(videoRecordings, null, 2));

  // 8. Experiment Parameters
  const paramDump = {
    modulationType: opts.sim.params.modulationType,
    modulatorArch: opts.sim.params.modulatorArch,
    demodulatorArch: opts.sim.params.demodulatorArch,
    waveform: opts.sim.params.waveform,
    messageAmplitudeV: opts.sim.params.messageAmplitude,
    messageFrequencyHz: opts.sim.params.messageFrequency,
    carrierAmplitudeV: opts.sim.params.carrierAmplitude,
    carrierFrequencyHz: opts.sim.params.carrierFrequency,
    amModIndex: opts.sim.params.amModIndex,
    fmFreqDeviationHz: opts.sim.params.fmFreqDeviation,
    pmPhaseSensitivityRadPerV: opts.sim.params.pmPhaseSensitivity,
    snrDb: opts.sim.params.snrDb,
    noiseType: opts.sim.params.noiseType,
    channelMedium: opts.sim.params.channelMedium,
    fsHz: opts.sim.params.fs,
  };
  zip.file('08_parameters/experiment_parameters.json', JSON.stringify(paramDump, null, 2));
  zip.file(
    '08_parameters/experiment_parameters.csv',
    ['parameter,value', ...Object.entries(paramDump).map(([k, v]) => `${k},${v}`)].join('\n')
  );

  // 9. Simulation Results
  const resultsDump = {
    amModulationIndex: opts.sim.metrics.amModulationIndex,
    isOvermodulated: opts.sim.metrics.isOvermodulated,
    fmBeta: opts.sim.metrics.fmBeta,
    carsonBandwidthHz: opts.sim.metrics.carsonBandwidthHz,
    theoreticalBandwidthHz: opts.sim.metrics.theoreticalBandwidthHz,
    amPowerEfficiencyPct: opts.sim.metrics.amPowerEfficiencyPct,
    preDetectionSnrDb: opts.sim.metrics.preDetectionSnrDb,
    postDetectionSnrDb: opts.sim.metrics.postDetectionSnrDb,
    reconstructionRmse: opts.sim.metrics.reconstructionRmse,
    reconstructionCorrelation: opts.sim.metrics.reconstructionCorrelation,
    linkBudget: opts.sim.metrics.linkBudget,
  };
  zip.file('09_results/simulation_metrics.json', JSON.stringify(resultsDump, null, 2));
  zip.file(
    '09_results/simulation_metrics.csv',
    ['metric,value', ...Object.entries(resultsDump).filter(([, v]) => typeof v !== 'object').map(([k, v]) => `${k},${v}`)].join('\n')
  );

  // 10. Diagrams topology
  const topoMd = [
    '# System Block Diagram Topology',
    '',
    '## Active Signal Connections',
    ...opts.sim.connections.map((c) => `- **${c.label}** (\`${c.signal.metadata.id}\`): ${c.fromBlock} -> ${c.toBlock} — \`${c.signal.metadata.equation}\``),
  ].join('\n');
  zip.file('10_diagrams/block_diagram_topology.md', topoMd);

  const manifest: NotebookLmManifest = {
    packageVersion: '2.0',
    generatedAt: timestamp,
    experimentTitle: expTitle,
    notebookLmCompatibilityNote:
      'Interactive lab notes are exported as human-readable Markdown, parameter JSON/CSV, formulas, and static PNG waveform snapshots. NotebookLM does not execute live interactive controls.',
    categories: {
      theory: theoryFiles,
      formulas: formulaFiles,
      labNotes: labNoteFiles,
      interactiveNotes: interactiveManifest,
      waveforms: waveformFiles,
      audioRecordings,
      videoRecordings,
      experimentParameters: paramFiles,
      simulationResults: resultFiles,
      diagrams: diagramFiles,
      observations: observationFiles,
    },
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file(
    'README_NOTEBOOKLM.md',
    [
      `# NotebookLM Study Package: ${expTitle}`,
      '',
      `Generated: ${timestamp}`,
      '',
      '## How to Upload',
      'Extract this archive and upload the Markdown (`.md`), CSV, and PNG files into your NotebookLM notebook as structured sources. Review `manifest.json` for full categorization across all 11 artifact categories.',
      '',
      '## Interactive Content Notice',
      manifest.notebookLmCompatibilityNote,
    ].join('\n')
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const slug = expTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 36);
  triggerDownload(blob, `notebooklm_package_${slug}.zip`);
  return manifest;
}
