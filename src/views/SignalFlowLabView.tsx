import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  FilePlus2,
  Maximize2,
  Play,
  RotateCcw,
  RotateCw,
  Square,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { LabBlockNode, getNodePortPosition } from '../components/lab/LabBlockNode';
import { LabDedicatedOutputsPanel } from '../components/lab/LabDedicatedOutputsPanel';
import { LabExperimentGuidePanel } from '../components/lab/LabExperimentGuidePanel';
import { LabOutputStrip } from '../components/lab/LabOutputStrip';
import { LabSidebar } from '../components/lab/LabSidebar';
import { LabSignalInspector } from '../components/lab/LabSignalInspector';
import type { VideoFrameSnapshot } from '../components/VideoAnalysisPanel';
import {
  clearExperimentWorkspace,
  loadExperimentWorkspace,
  saveExperimentWorkspace,
  type ExperimentTemplate,
} from '../data/experiments';
import { LAB_BLOCK_CATALOG } from '../lab/catalog';
import { simulateLabGraph, validateWireConnection } from '../lab/engine';
import { createBlankWorkspace, createLabNode, LAB_PRESET_EXPERIMENTS } from '../lab/presets';
import type { LabBlockKind, LabNode, LabParamValue, LabWire } from '../lab/types';
import { buildReferenceSignalFromParams, compareSignals } from '../utils/experimentCompare';

interface SignalFlowLabViewProps {
  activeExperiment?: ExperimentTemplate | null;
  onExitExperiment?: () => void;
  externalVideoSnapshot?: VideoFrameSnapshot | null;
}

function computeBezierPath(
  x1: number,
  y1: number,
  s1: 'left' | 'right' | 'top' | 'bottom',
  x2: number,
  y2: number,
  s2: 'left' | 'right' | 'top' | 'bottom'
): { path: string; midX: number; midY: number } {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const offset = Math.max(44, Math.min(140, dist * 0.45));

  const dirVec = (side: 'left' | 'right' | 'top' | 'bottom') => {
    switch (side) {
      case 'right':
        return { dx: offset, dy: 0 };
      case 'left':
        return { dx: -offset, dy: 0 };
      case 'bottom':
        return { dx: 0, dy: offset };
      case 'top':
        return { dx: 0, dy: -offset };
    }
  };

  const c1 = dirVec(s1);
  const c2 = dirVec(s2);
  const cx1 = x1 + c1.dx;
  const cy1 = y1 + c1.dy;
  const cx2 = x2 + c2.dx;
  const cy2 = y2 + c2.dy;

  // Midpoint on cubic Bézier at t = 0.5
  const midX = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
  const midY = 0.125 * y1 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y2;

  return {
    path: `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`,
    midX,
    midY,
  };
}

export const SignalFlowLabView: React.FC<SignalFlowLabViewProps> = ({
  activeExperiment = null,
  onExitExperiment,
  externalVideoSnapshot = null,
}) => {
  const initialPreset = LAB_PRESET_EXPERIMENTS[0];
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [nodes, setNodes] = useState<LabNode[]>(() => initialPreset.nodes.map((n) => ({ ...n, params: { ...n.params } })));
  const [wires, setWires] = useState<LabWire[]>(() => initialPreset.wires.map((w) => ({ ...w })));

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'parameters' | 'library'>('parameters');

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>(() =>
    initialPreset.nodes[0] ? [initialPreset.nodes[0].id] : []
  );
  const [selectedWireId, setSelectedWireId] = useState<string | null>(initialPreset.defaultWireId ?? null);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [inspectorDocked, setInspectorDocked] = useState<boolean>(true);

  const [zoom, setZoom] = useState<number>(0.72);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 14, y: 24 });

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [phaseTick, setPhaseTick] = useState<number>(0);
  const [simVersion, setSimVersion] = useState<number>(0);
  const [connectionToast, setConnectionToast] = useState<string | null>(null);
  const [experimentNotes, setExperimentNotes] = useState<string>('');
  const [experimentJustSaved, setExperimentJustSaved] = useState<boolean>(false);
  const loadedExperimentIdRef = useRef<string | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<
    | { type: 'none' }
    | {
        type: 'nodes';
        startClientX: number;
        startClientY: number;
        initialPositions: Record<string, { x: number; y: number }>;
      }
    | {
        type: 'resize';
        nodeId: string;
        startClientX: number;
        startClientY: number;
        startW: number;
        startH: number;
      }
    | {
        type: 'pan';
        startClientX: number;
        startClientY: number;
        startPanX: number;
        startPanY: number;
      }
  >({ type: 'none' });

  const [wiringFrom, setWiringFrom] = useState<{
    nodeId: string;
    portId: string;
    direction: 'in' | 'out';
  } | null>(null);
  const [pointerCanvasPos, setPointerCanvasPos] = useState<{ x: number; y: number } | null>(null);

  // Subtle animation tick when "Run Simulation" live mode is active
  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setPhaseTick((p) => (p + 1) % 1000);
    }, 120);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  // Clear connection error banner automatically
  useEffect(() => {
    if (!connectionToast) return;
    const t = window.setTimeout(() => setConnectionToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [connectionToast]);

  const simulation = useMemo(() => {
    void simVersion;
    return simulateLabGraph(nodes, wires, {
      phaseShiftSec: isRunning ? phaseTick * 0.00012 : 0,
    });
  }, [nodes, wires, isRunning, phaseTick, simVersion]);

  const selectedNode = useMemo(() => {
    if (selectedNodeIds.length !== 1) return null;
    return nodes.find((n) => n.id === selectedNodeIds[0]) ?? null;
  }, [nodes, selectedNodeIds]);

  const inspectedWire = useMemo(() => {
    if (selectedWireId && simulation.wireSignals[selectedWireId]) {
      return simulation.wireSignals[selectedWireId];
    }
    const all = Object.values(simulation.wireSignals);
    return all.length > 0 ? all[all.length - 1] : null;
  }, [selectedWireId, simulation.wireSignals]);

  // Load saved workspace or partial starter circuit whenever an Experiment is opened in the Lab
  useEffect(() => {
    if (!activeExperiment) {
      loadedExperimentIdRef.current = null;
      return;
    }
    if (loadedExperimentIdRef.current === activeExperiment.id) return;
    loadedExperimentIdRef.current = activeExperiment.id;

    const saved = loadExperimentWorkspace(activeExperiment.id);
    if (saved) {
      setNodes(saved.nodes.map((n) => ({ ...n, params: { ...n.params } })));
      setWires(saved.wires.map((w) => ({ ...w })));
      setExperimentNotes(saved.notes ?? '');
      setSelectedNodeIds(saved.nodes[0] ? [saved.nodes[0].id] : []);
      setSelectedWireId(saved.wires[saved.wires.length - 1]?.id ?? null);
    } else {
      setNodes(activeExperiment.starterNodes.map((n) => ({ ...n, params: { ...n.params } })));
      setWires(activeExperiment.starterWires.map((w) => ({ ...w })));
      setExperimentNotes('');
      setSelectedNodeIds(activeExperiment.starterNodes[0] ? [activeExperiment.starterNodes[0].id] : []);
      setSelectedWireId(null);
    }
    setActivePresetId('custom');
    setInspectorOpen(false);
    setSidebarCollapsed(false);
    setSidebarTab('library');
    setZoom(0.92);
    setPan({ x: 24, y: 24 });
  }, [activeExperiment]);

  const handleSaveExperimentProgress = useCallback(() => {
    if (!activeExperiment) return;
    saveExperimentWorkspace({
      experimentId: activeExperiment.id,
      nodes,
      wires,
      notes: experimentNotes,
      savedAt: new Date().toISOString(),
    });
    setExperimentJustSaved(true);
    window.setTimeout(() => setExperimentJustSaved(false), 2000);
  }, [activeExperiment, experimentNotes, nodes, wires]);

  const handleResetExperimentWorkspace = useCallback(() => {
    if (!activeExperiment) return;
    clearExperimentWorkspace(activeExperiment.id);
    setNodes(activeExperiment.starterNodes.map((n) => ({ ...n, params: { ...n.params } })));
    setWires(activeExperiment.starterWires.map((w) => ({ ...w })));
    setExperimentNotes('');
    setSelectedNodeIds(activeExperiment.starterNodes[0] ? [activeExperiment.starterNodes[0].id] : []);
    setSelectedWireId(null);
    setInspectorOpen(false);
  }, [activeExperiment]);

  const handleExportExperimentJson = useCallback(() => {
    if (!activeExperiment) return;
    const comparison = inspectedWire
      ? compareSignals(
          inspectedWire.signal,
          buildReferenceSignalFromParams(
            activeExperiment.referenceKind,
            inspectedWire.signal.time,
            inspectedWire.signal.fs,
            activeExperiment.referenceAmpV,
            activeExperiment.referenceFreqHz
          )
        )
      : null;
    const payload = {
      experimentId: activeExperiment.id,
      title: activeExperiment.title,
      exportedAt: new Date().toISOString(),
      notes: experimentNotes,
      nodeCount: nodes.length,
      wireCount: wires.length,
      nodes,
      wires,
      measuredStats: inspectedWire?.stats ?? null,
      comparison,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `experiment-${activeExperiment.id}-results.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [activeExperiment, experimentNotes, inspectedWire, nodes, wires]);

  const handleExportExperimentCsv = useCallback(() => {
    if (!activeExperiment) return;
    const lines = ['time_s,actual_V,expected_V'];
    if (inspectedWire) {
      const ref = buildReferenceSignalFromParams(
        activeExperiment.referenceKind,
        inspectedWire.signal.time,
        inspectedWire.signal.fs,
        activeExperiment.referenceAmpV,
        activeExperiment.referenceFreqHz
      );
      const n = Math.min(inspectedWire.signal.samples.length, ref.samples.length);
      for (let i = 0; i < n; i++) {
        lines.push(
          `${inspectedWire.signal.time[i].toFixed(8)},${inspectedWire.signal.samples[i].toFixed(6)},${ref.samples[i].toFixed(6)}`
        );
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `experiment-${activeExperiment.id}-waveform.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [activeExperiment, inspectedWire]);

  const toCanvasCoords = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: 100, y: 100 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const handleLoadPreset = useCallback((presetId: string) => {
    const preset = LAB_PRESET_EXPERIMENTS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setNodes(preset.nodes.map((n) => ({ ...n, params: { ...n.params } })));
    setWires(preset.wires.map((w) => ({ ...w })));
    setSelectedNodeIds(preset.nodes[0] ? [preset.nodes[0].id] : []);
    setSelectedWireId(preset.defaultWireId ?? null);
    setInspectorOpen(false);
    setPhaseTick(0);
    setZoom(preset.id === 'complete-tx-rx' ? 0.72 : 0.9);
    setPan({ x: 14, y: 24 });
  }, []);

  const handleBlankWorkspace = useCallback(() => {
    const blank = createBlankWorkspace();
    setActivePresetId('custom');
    setNodes(blank.nodes);
    setWires(blank.wires);
    setSelectedNodeIds([]);
    setSelectedWireId(null);
    setInspectorOpen(false);
    setSidebarCollapsed(false);
    setSidebarTab('library');
    setPhaseTick(0);
    setZoom(1.0);
    setPan({ x: 16, y: 16 });
  }, []);

  const handleResetWorkspace = useCallback(() => {
    if (activePresetId === 'custom') {
      handleBlankWorkspace();
    } else {
      handleLoadPreset(activePresetId);
    }
  }, [activePresetId, handleBlankWorkspace, handleLoadPreset]);

  const handleAddBlockAt = useCallback(
    (kind: LabBlockKind, x?: number, y?: number) => {
      const def = LAB_BLOCK_CATALOG[kind];
      const col = nodes.length % 4;
      const row = Math.floor(nodes.length / 4);
      const posX = Math.max(20, Math.round(x ?? 40 + col * 275));
      const posY = Math.max(20, Math.round(y ?? 80 + row * 165));
      const created = createLabNode(kind, posX, posY);
      setNodes((prev) => [...prev, created]);
      setSelectedNodeIds([created.id]);
      setSelectedWireId(null);
      setSidebarCollapsed(false);
      setSidebarTab('parameters');
      void def;
    },
    [nodes.length]
  );

  const handleDeleteNodes = useCallback((idsToDelete: string[]) => {
    if (idsToDelete.length === 0) return;
    const setIds = new Set(idsToDelete);
    setNodes((prev) => prev.filter((n) => !setIds.has(n.id)));
    setWires((prev) => {
      const kept = prev.filter((w) => !setIds.has(w.fromNodeId) && !setIds.has(w.toNodeId));
      return kept;
    });
    setSelectedNodeIds((prev) => prev.filter((id) => !setIds.has(id)));
  }, []);

  const handleDeleteWire = useCallback(
    (wireId: string) => {
      setWires((prev) => prev.filter((w) => w.id !== wireId));
      if (selectedWireId === wireId) {
        setSelectedWireId(null);
        setInspectorOpen(false);
      }
    },
    [selectedWireId]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (selectedNodeIds.length === 0) return;
    const selSet = new Set(selectedNodeIds);
    const clones: LabNode[] = [];
    for (const node of nodes) {
      if (!selSet.has(node.id)) continue;
      clones.push({
        ...node,
        id: `node-${node.kind}-${Math.random().toString(36).slice(2, 7)}`,
        label: `${node.label} (Copy)`,
        x: node.x + 36,
        y: node.y + 36,
        params: { ...node.params },
      });
    }
    setNodes((prev) => [...prev, ...clones]);
    setSelectedNodeIds(clones.map((c) => c.id));
  }, [nodes, selectedNodeIds]);

  const handleRotateSelected = useCallback(() => {
    if (selectedNodeIds.length === 0) return;
    const selSet = new Set(selectedNodeIds);
    setNodes((prev) =>
      prev.map((n) =>
        selSet.has(n.id)
          ? { ...n, rotation: ((n.rotation + 90) % 360) as 0 | 90 | 180 | 270 }
          : n
      )
    );
  }, [selectedNodeIds]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'Escape') {
        setWiringFrom(null);
        setPointerCanvasPos(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedWireId) {
          handleDeleteWire(selectedWireId);
        } else if (selectedNodeIds.length > 0) {
          handleDeleteNodes(selectedNodeIds);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDeleteNodes, handleDeleteWire, selectedNodeIds, selectedWireId]);

  const tryCreateWire = useCallback(
    (
      from: { nodeId: string; portId: string; direction: 'in' | 'out' },
      to: { nodeId: string; portId: string; direction: 'in' | 'out' }
    ) => {
      if (from.direction === to.direction) {
        setConnectionToast('Connect an Output terminal (right) to an Input terminal (left).');
        return;
      }
      const outEnd = from.direction === 'out' ? from : to;
      const inEnd = from.direction === 'in' ? from : to;

      const candidate = {
        fromNodeId: outEnd.nodeId,
        fromPortId: outEnd.portId,
        toNodeId: inEnd.nodeId,
        toPortId: inEnd.portId,
      };
      const check = validateWireConnection(nodes, wires, candidate);
      if (!check.valid) {
        setConnectionToast(check.reason ?? 'Invalid block connection.');
        return;
      }

      const newWire: LabWire = {
        id: `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        ...candidate,
      };
      setWires((prev) => {
        const filtered = check.replacesWireId
          ? prev.filter((w) => w.id !== check.replacesWireId)
          : prev;
        return [...filtered, newWire];
      });
      setSelectedWireId(newWire.id);
      setConnectionToast(null);
    },
    [nodes, wires]
  );

  // Global mouse move / up handlers for smooth block dragging, resizing, panning, and wire dragging
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const ds = dragStateRef.current;
      if (ds.type === 'nodes') {
        const dx = (e.clientX - ds.startClientX) / zoom;
        const dy = (e.clientY - ds.startClientY) / zoom;
        setNodes((prev) =>
          prev.map((n) => {
            const init = ds.initialPositions[n.id];
            if (!init) return n;
            return {
              ...n,
              x: Math.max(0, Math.round(init.x + dx)),
              y: Math.max(0, Math.round(init.y + dy)),
            };
          })
        );
      } else if (ds.type === 'resize') {
        const dx = (e.clientX - ds.startClientX) / zoom;
        const dy = (e.clientY - ds.startClientY) / zoom;
        setNodes((prev) =>
          prev.map((n) =>
            n.id === ds.nodeId
              ? {
                  ...n,
                  width: Math.max(152, Math.min(340, Math.round(ds.startW + dx))),
                  height: Math.max(94, Math.min(220, Math.round(ds.startH + dy))),
                }
              : n
          )
        );
      } else if (ds.type === 'pan') {
        setPan({
          x: ds.startPanX + (e.clientX - ds.startClientX),
          y: ds.startPanY + (e.clientY - ds.startClientY),
        });
      }

      if (wiringFrom) {
        setPointerCanvasPos(toCanvasCoords(e.clientX, e.clientY));
      }
    };

    const onMouseUp = () => {
      dragStateRef.current = { type: 'none' };
      // Keep wiringFrom active briefly only if user released directly on empty canvas? No, cancel drag on empty release
      // Wait: if user clicked output port without dragging to support click-then-click, check distance
      if (wiringFrom && pointerCanvasPos) {
        const fromNode = nodes.find((n) => n.id === wiringFrom.nodeId);
        if (fromNode) {
          const portPt = getNodePortPosition(fromNode, wiringFrom.portId, wiringFrom.direction);
          const dist = Math.hypot(pointerCanvasPos.x - portPt.x, pointerCanvasPos.y - portPt.y);
          if (dist > 22) {
            setWiringFrom(null);
            setPointerCanvasPos(null);
          }
        }
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [nodes, pointerCanvasPos, toCanvasCoords, wiringFrom, zoom]);

  const handleMouseDownBody = useCallback(
    (e: React.MouseEvent, nodeId: string) => {
      e.stopPropagation();
      let nextSelected = selectedNodeIds;
      if (e.shiftKey) {
        nextSelected = selectedNodeIds.includes(nodeId)
          ? selectedNodeIds.filter((id) => id !== nodeId)
          : [...selectedNodeIds, nodeId];
      } else if (!selectedNodeIds.includes(nodeId)) {
        nextSelected = [nodeId];
      }
      setSelectedNodeIds(nextSelected);
      setSidebarTab('parameters');

      const initialPositions: Record<string, { x: number; y: number }> = {};
      for (const n of nodes) {
        if (nextSelected.includes(n.id)) {
          initialPositions[n.id] = { x: n.x, y: n.y };
        }
      }
      dragStateRef.current = {
        type: 'nodes',
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialPositions,
      };
    },
    [nodes, selectedNodeIds]
  );

  const handleMouseDownResize = useCallback(
    (e: React.MouseEvent, nodeId: string) => {
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return;
      dragStateRef.current = {
        type: 'resize',
        nodeId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startW: node.width,
        startH: node.height,
      };
    },
    [nodes]
  );

  const handlePortPointerDown = useCallback(
    (e: React.MouseEvent, nodeId: string, portId: string, direction: 'in' | 'out') => {
      if (wiringFrom && wiringFrom.nodeId !== nodeId && wiringFrom.direction !== direction) {
        tryCreateWire(wiringFrom, { nodeId, portId, direction });
        setWiringFrom(null);
        setPointerCanvasPos(null);
        return;
      }
      setWiringFrom({ nodeId, portId, direction });
      setPointerCanvasPos(toCanvasCoords(e.clientX, e.clientY));
    },
    [toCanvasCoords, tryCreateWire, wiringFrom]
  );

  const handlePortPointerUp = useCallback(
    (_e: React.MouseEvent, nodeId: string, portId: string, direction: 'in' | 'out') => {
      if (!wiringFrom) return;
      if (wiringFrom.nodeId === nodeId && wiringFrom.portId === portId) return;
      tryCreateWire(wiringFrom, { nodeId, portId, direction });
      setWiringFrom(null);
      setPointerCanvasPos(null);
    },
    [tryCreateWire, wiringFrom]
  );

  const handleUpdateNodeParam = useCallback((nodeId: string, key: string, value: LabParamValue) => {
    setNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, params: { ...n.params, [key]: value } } : n))
    );
  }, []);

  const handleUpdateNodeLabel = useCallback((nodeId: string, label: string) => {
    setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, label } : n)));
  }, []);

  const handleUploadAudio = useCallback(async (nodeId: string, file: File) => {
    const buf = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(buf);
      const raw = decoded.getChannelData(0);
      const targetLen = 2048;
      const out = new Float64Array(targetLen);
      const step = Math.max(1, Math.floor(raw.length / targetLen));
      let peak = 0;
      for (let i = 0; i < targetLen; i++) {
        const idx = Math.min(raw.length - 1, i * step);
        out[i] = raw[idx];
        if (Math.abs(out[i]) > peak) peak = Math.abs(out[i]);
      }
      if (peak > 1e-5) {
        for (let i = 0; i < targetLen; i++) out[i] /= peak;
      }
      setNodes((prev) =>
        prev.map((n) =>
          n.id === nodeId ? { ...n, customAudioSamples: out, customAudioName: file.name } : n
        )
      );
    } finally {
      await ctx.close();
    }
  }, []);

  const handleSelectWire = useCallback((wireId: string) => {
    setSelectedWireId(wireId);
    setInspectorOpen(true);
  }, []);

  const handleInspectNodeOutput = useCallback(
    (nodeId: string) => {
      const wire =
        wires.find((w) => w.fromNodeId === nodeId) ?? wires.find((w) => w.toNodeId === nodeId);
      if (wire) {
        handleSelectWire(wire.id);
      }
    },
    [handleSelectWire, wires]
  );

  const handleFitCanvas = useCallback(() => {
    if (nodes.length === 0) {
      setZoom(1);
      setPan({ x: 16, y: 16 });
      return;
    }
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + n.width));
    const maxY = Math.max(...nodes.map((n) => n.y + n.height));
    const rect = canvasRef.current?.getBoundingClientRect();
    const viewW = rect?.width ?? 900;
    const viewH = rect?.height ?? 420;
    const spanW = Math.max(200, maxX - minX + 80);
    const spanH = Math.max(160, maxY - minY + 80);
    const nextZoom = Math.max(0.55, Math.min(1.15, Math.min(viewW / spanW, viewH / spanH)));
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({
      x: Math.round((viewW - (maxX - minX) * nextZoom) / 2 - minX * nextZoom),
      y: Math.round((viewH - (maxY - minY) * nextZoom) / 2 - minY * nextZoom),
    });
  }, [nodes]);

  // Rubber-band line endpoint when wiring
  const rubberBandPath = useMemo(() => {
    if (!wiringFrom || !pointerCanvasPos) return null;
    const fromNode = nodes.find((n) => n.id === wiringFrom.nodeId);
    if (!fromNode) return null;
    const pt = getNodePortPosition(fromNode, wiringFrom.portId, wiringFrom.direction);
    return computeBezierPath(
      pt.x,
      pt.y,
      pt.side,
      pointerCanvasPos.x,
      pointerCanvasPos.y,
      pt.side === 'right' ? 'left' : 'right'
    ).path;
  }, [nodes, pointerCanvasPos, wiringFrom]);

  return (
    <div className="flex flex-col gap-3">
      {/* Top Laboratory Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-sm px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <h1 className="text-sm font-bold text-[#163458] tracking-tight">
              Interactive Signal Flow Laboratory
            </h1>
            <p className="text-[11px] text-slate-500">
              Build systems from blocks, wire ports, and click any connection wire to inspect its signal.
            </p>
          </div>

          <div className="h-6 w-px bg-slate-200 hidden sm:block" />

          {/* Preset Experiments Selector */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="preset-select" className="text-xs font-medium text-slate-600">
              Experiment:
            </label>
            <select
              id="preset-select"
              data-testid="lab-preset-select"
              value={activePresetId}
              onChange={(e) => {
                if (e.target.value === 'custom') handleBlankWorkspace();
                else handleLoadPreset(e.target.value);
              }}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-[#163458] focus:outline-none focus:border-[#1d5bbf]"
            >
              {LAB_PRESET_EXPERIMENTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="custom">Blank Custom Workspace</option>
            </select>
          </div>

          <button
            type="button"
            data-testid="lab-blank-btn"
            onClick={handleBlankWorkspace}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-[#1d5bbf]" />
            <span>Blank Canvas</span>
          </button>
        </div>

        {/* Simulation + Selection + Zoom Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="lab-run-btn"
            onClick={() => {
              setSimVersion((v) => v + 1);
              setIsRunning((r) => !r);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              isRunning
                ? 'bg-amber-600 text-white hover:bg-amber-700'
                : 'bg-[#163458] text-white hover:bg-[#1d4678]'
            }`}
          >
            {isRunning ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isRunning ? 'Stop Simulation' : 'Run Simulation'}</span>
          </button>

          <button
            type="button"
            data-testid="lab-reset-btn"
            onClick={handleResetWorkspace}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5 hidden md:block" />

          <button
            type="button"
            onClick={handleDuplicateSelected}
            disabled={selectedNodeIds.length === 0}
            title="Duplicate selected block"
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRotateSelected}
            disabled={selectedNodeIds.length === 0}
            title="Rotate selected block 90°"
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (selectedWireId) handleDeleteWire(selectedWireId);
              else handleDeleteNodes(selectedNodeIds);
            }}
            disabled={selectedNodeIds.length === 0 && !selectedWireId}
            title="Delete selected block or wire"
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-red-600 hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5 hidden md:block" />

          <div className="flex items-center border border-slate-200 rounded-lg bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
              aria-label="Zoom out"
              className="p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono tabular-nums text-slate-700">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
              aria-label="Zoom in"
              className="p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitCanvas}
              title="Fit diagram to canvas"
              className="p-1.5 border-l border-slate-200 text-slate-600 hover:bg-slate-100"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Main Split Area: Left Panel + Workspace Canvas */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch">
        <LabSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          activeTab={sidebarTab}
          onChangeTab={setSidebarTab}
          selectedNode={selectedNode}
          onAddBlock={(kind) => handleAddBlockAt(kind)}
          onUpdateNodeParam={handleUpdateNodeParam}
          onUpdateNodeLabel={handleUpdateNodeLabel}
          onUploadAudio={handleUploadAudio}
          onApplyParameters={() => setSimVersion((v) => v + 1)}
        />

        {/* Workspace Column */}
        <div className="flex-1 min-w-0 flex flex-col gap-3">
          {/* Canvas Card */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
            {/* Sandbox Header Bar */}
            <div className="px-4 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-[#163458]">Sandbox</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">Interactive Block Diagram Editor</span>
                {wiringFrom && (
                  <span className="ml-2 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                    Click any target {wiringFrom.direction === 'out' ? 'input' : 'output'} port to wire (Esc to cancel)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500 tabular-nums">
                <span>{nodes.length} blocks</span>
                <span>·</span>
                <span>{wires.length} wires</span>
                <span>·</span>
                <span>f_s {(simulation.fs / 1000).toFixed(0)} kHz</span>
              </div>
            </div>

            {connectionToast && (
              <div
                role="alert"
                className="px-4 py-2 bg-red-50 border-b border-red-200 text-xs text-red-800 flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{connectionToast}</span>
              </div>
            )}

            {/* Interactive Canvas Viewport */}
            <div
              ref={canvasRef}
              data-testid="lab-canvas"
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('application/x-lab-block')) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }
              }}
              onDrop={(e) => {
                const kind = e.dataTransfer.getData('application/x-lab-block') as LabBlockKind;
                if (!kind || !LAB_BLOCK_CATALOG[kind]) return;
                e.preventDefault();
                const pt = toCanvasCoords(e.clientX, e.clientY);
                handleAddBlockAt(kind, pt.x - 90, pt.y - 45);
              }}
              onMouseDown={(e) => {
                // Pan when dragging empty workspace background
                if (wiringFrom) {
                  setWiringFrom(null);
                  setPointerCanvasPos(null);
                }
                setSelectedNodeIds([]);
                dragStateRef.current = {
                  type: 'pan',
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startPanX: pan.x,
                  startPanY: pan.y,
                };
              }}
              style={{
                backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)',
                backgroundSize: `${Math.max(12, Math.round(20 * zoom))}px ${Math.max(12, Math.round(20 * zoom))}px`,
                backgroundPosition: `${pan.x}px ${pan.y}px`,
              }}
              className="relative h-[430px] sm:h-[460px] w-full overflow-hidden bg-[#fbfdff] cursor-grab active:cursor-grabbing"
            >
              {nodes.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-6 text-center">
                  <div className="max-w-md bg-white/95 border border-slate-200 rounded-xl p-5 shadow-xs space-y-2">
                    <div className="text-sm font-bold text-[#163458]">Blank Signal Flow Canvas</div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Drag or click blocks from the left <strong>Library</strong> panel onto this workspace, wire output nodes to input nodes, and click any wire to inspect its mathematical signal.
                    </p>
                  </div>
                </div>
              )}

              {/* Transformed Stage (Blocks + Wires share identical local coordinate space) */}
              <div
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: '0 0',
                }}
                className="absolute inset-0"
              >
                {/* SVG Wires Layer */}
                <svg
                  className="absolute overflow-visible pointer-events-none"
                  style={{ left: 0, top: 0, width: 2400, height: 1400 }}
                >
                  <defs>
                    <marker
                      id="lab-arrow-default"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
                    </marker>
                    <marker
                      id="lab-arrow-selected"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="7"
                      markerHeight="7"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d5bbf" />
                    </marker>
                  </defs>

                  {wires.map((wire) => {
                    const fromNode = nodes.find((n) => n.id === wire.fromNodeId);
                    const toNode = nodes.find((n) => n.id === wire.toNodeId);
                    if (!fromNode || !toNode) return null;
                    const p1 = getNodePortPosition(fromNode, wire.fromPortId, 'out');
                    const p2 = getNodePortPosition(toNode, wire.toPortId, 'in');
                    const { path, midX, midY } = computeBezierPath(p1.x, p1.y, p1.side, p2.x, p2.y, p2.side);
                    const isSelected = selectedWireId === wire.id;
                    const computed = simulation.wireSignals[wire.id];

                    return (
                      <g
                        key={wire.id}
                        data-testid={`lab-wire-${wire.id}`}
                        className="pointer-events-auto cursor-pointer group"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectWire(wire.id);
                        }}
                      >
                        {/* Generous click hitbox */}
                        <path d={path} fill="none" stroke="transparent" strokeWidth={18} />

                        {/* Visible signal line */}
                        <path
                          d={path}
                          fill="none"
                          stroke={isSelected ? '#1d5bbf' : '#7c8ea6'}
                          strokeWidth={isSelected ? 3.2 : 2.1}
                          markerEnd={
                            isSelected ? 'url(#lab-arrow-selected)' : 'url(#lab-arrow-default)'
                          }
                          className="transition-colors group-hover:stroke-[#1d5bbf]"
                        />

                        {/* Probe Junction Badge on Wire (click to inspect!) */}
                        <g transform={`translate(${midX}, ${midY})`}>
                          <circle
                            r={10}
                            fill={isSelected ? '#1d5bbf' : '#ffffff'}
                            stroke={isSelected ? '#163458' : '#94a3b8'}
                            strokeWidth={1.5}
                            className="group-hover:stroke-[#1d5bbf]"
                          />
                          <path
                            d="M -4 0 H 4 M 0 -4 V 4"
                            stroke={isSelected ? '#ffffff' : '#64748b'}
                            strokeWidth={1.5}
                            strokeLinecap="round"
                          />
                        </g>
                      </g>
                    );
                  })}

                  {/* Active Wire Drag Preview */}
                  {rubberBandPath && (
                    <path
                      d={rubberBandPath}
                      fill="none"
                      stroke="#1d5bbf"
                      strokeWidth={2.5}
                      strokeDasharray="6 4"
                    />
                  )}
                </svg>

                {/* Interactive Blocks */}
                {nodes.map((node) => (
                  <LabBlockNode
                    key={node.id}
                    node={node}
                    result={simulation.nodeResults[node.id]}
                    wires={wires}
                    isSelected={selectedNodeIds.includes(node.id)}
                    isDraggingWireFrom={wiringFrom}
                    onMouseDownBody={handleMouseDownBody}
                    onMouseDownResize={handleMouseDownResize}
                    onPortPointerDown={handlePortPointerDown}
                    onPortPointerUp={handlePortPointerUp}
                    onDeleteNode={(id) => handleDeleteNodes([id])}
                    onInspectNodeOutput={handleInspectNodeOutput}
                  />
                ))}
              </div>
            </div>

            {/* Subtle diagnostics footer when missing inputs / errors exist */}
            {simulation.diagnostics.length > 0 && (
              <div className="px-4 py-1.5 bg-amber-50/70 border-t border-amber-200 flex flex-wrap items-center gap-3 text-[11px] text-amber-900">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="truncate">{simulation.diagnostics[0].message}</span>
                {simulation.diagnostics.length > 1 && (
                  <span className="font-mono text-amber-700">
                    (+{simulation.diagnostics.length - 1} more)
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Wire Signal Inspector (Docked or Floating) */}
          {inspectorOpen && inspectedWire && (
            <LabSignalInspector
              computedWire={inspectedWire}
              docked={inspectorDocked}
              onToggleDock={() => setInspectorDocked((d) => !d)}
              onClose={() => setInspectorOpen(false)}
              onDeleteWire={handleDeleteWire}
            />
          )}

          {/* Dedicated Adaptive Output Block Cards */}
          <LabDedicatedOutputsPanel
            nodes={nodes}
            simulation={simulation}
            externalVideoSnapshot={externalVideoSnapshot}
          />

          {/* Bottom Output 1..4 Live Cards */}
          <LabOutputStrip
            simulation={simulation}
            selectedWireId={selectedWireId}
            onSelectWire={handleSelectWire}
          />
        </div>

        {/* Experiment Guide Side Panel when opened from Study Mode Experiments */}
        {activeExperiment && (
          <LabExperimentGuidePanel
            experiment={activeExperiment}
            inspectedWire={inspectedWire}
            notes={experimentNotes}
            onChangeNotes={setExperimentNotes}
            onSaveProgress={handleSaveExperimentProgress}
            onResetExperiment={handleResetExperimentWorkspace}
            onExportJson={handleExportExperimentJson}
            onExportCsv={handleExportExperimentCsv}
            onExit={() => onExitExperiment?.()}
            justSaved={experimentJustSaved}
          />
        )}
      </div>
    </div>
  );
};
