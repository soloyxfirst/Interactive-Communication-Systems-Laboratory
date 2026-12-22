import { loadStructuredNotes, saveStructuredNotes, type NoteAttachment, type StructuredNote } from '../types/notes';

export function exportCsvRows(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const esc = (val: string | number) => {
    const s = String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function svgElementToPngDataUrl(svgEl: SVGSVGElement | null, scale = 2): Promise<string | null> {
  if (!svgEl) return null;
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  const vb = svgEl.viewBox.baseVal;
  const width = vb && vb.width > 0 ? vb.width : svgEl.clientWidth || 720;
  const height = vb && vb.height > 0 ? vb.height : svgEl.clientHeight || 360;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));

  const serialized = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadSvgAsPng(svgEl: SVGSVGElement | null, filename: string): Promise<boolean> {
  const dataUrl = await svgElementToPngDataUrl(svgEl);
  if (!dataUrl) return false;
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  a.click();
  return true;
}

export function savePropagationNote(opts: {
  title: string;
  body: string;
  equations: string[];
  parameters: Record<string, string | number>;
  observations: string;
  results: string;
  moduleLabel: string;
  diagramDataUrl?: string | null;
}): StructuredNote {
  const notes = loadStructuredNotes();
  const now = new Date().toISOString();
  const attachments: NoteAttachment[] = [];
  if (opts.diagramDataUrl) {
    attachments.push({
      id: `att-prop-${Date.now()}`,
      label: opts.title,
      dataUrl: opts.diagramDataUrl,
      kind: 'diagram',
    });
  }
  const newNote: StructuredNote = {
    id: `note-prop-${Date.now()}`,
    title: opts.title,
    category: 'Experiment',
    body: opts.body,
    equations: opts.equations,
    parameters: opts.parameters,
    observations: opts.observations,
    results: opts.results,
    references: ['AAU Communication Systems Lab — Propagation & Channel Experiments'],
    attachments,
    interactiveSource: {
      module: opts.moduleLabel,
      signalLabel: opts.title,
      interactionSummary: 'Saved directly from interactive Propagation & Channel Experiment.',
    },
    createdAt: now,
    updatedAt: now,
  };
  saveStructuredNotes([newNote, ...notes]);
  return newNote;
}
