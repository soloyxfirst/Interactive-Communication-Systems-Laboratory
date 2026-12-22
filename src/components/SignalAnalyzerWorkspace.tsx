import React, { useState } from 'react';
import { Columns2, Grid2x2, Maximize2, Minimize2, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { DomainType, SignalData } from '../dsp/types';
import { FrequencyDomainPlot } from './charts/FrequencyDomainPlot';
import { PhasorDomainPlot } from './charts/PhasorDomainPlot';
import { TimeDomainPlot } from './charts/TimeDomainPlot';
import { WaterfallPlot } from './charts/WaterfallPlot';

interface SignalAnalyzerWorkspaceProps {
  signal: SignalData;
  availableSignals?: Array<{ id: string; label: string }>;
  selectedSignalId?: string;
  onSelectSignal?: (id: string) => void;
  titlePrefix?: string;
  minimalToolbar?: boolean;
  phasorLabel?: string;
  waterfallLabel?: string;
  /** Optional override for Listen button so uploaded audio / video audio plays directly instead of generated tone. */
  externalAudioOverride?: {
    isPlaying: boolean;
    label?: string;
    disabled?: boolean;
    statusMessage?: string | null;
    onToggle: () => void;
  };
}

type LayoutMode = 'grid' | 'expanded' | 'compare';

export const SignalAnalyzerWorkspace: React.FC<SignalAnalyzerWorkspaceProps> = ({
  signal,
  availableSignals,
  selectedSignalId,
  onSelectSignal,
  titlePrefix = 'Signal Inspector',
  minimalToolbar = false,
  phasorLabel = 'Phasor Domain',
  waterfallLabel = 'Waterfall Plot',
  externalAudioOverride,
}) => {
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('grid');
  const [primaryDomain, setPrimaryDomain] = useState<DomainType>('time');
  const [compareDomain, setCompareDomain] = useState<DomainType>('frequency');
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const audioCtxRef = React.useRef<AudioContext | null>(null);

  const domainMeta: Record<DomainType, { label: string }> = {
    time: { label: 'Time Domain' },
    frequency: { label: 'Frequency Domain' },
    phasor: { label: phasorLabel },
    waterfall: { label: waterfallLabel },
  };

  const handleDomainClick = (domain: DomainType) => {
    if (layoutMode === 'compare') {
      if (domain !== primaryDomain) {
        setCompareDomain(domain);
      }
    } else {
      setPrimaryDomain(domain);
      if (layoutMode === 'grid') {
        setLayoutMode('expanded');
      }
    }
  };

  const handleToggleExpand = (domain: DomainType) => {
    if (layoutMode === 'expanded' && primaryDomain === domain) {
      setLayoutMode('grid');
    } else {
      setPrimaryDomain(domain);
      setLayoutMode('expanded');
    }
  };

  const handleRestoreDefault = () => {
    setLayoutMode('grid');
    setPrimaryDomain('time');
    setCompareDomain('frequency');
  };

  const handlePlayAudio = () => {
    if (externalAudioOverride) {
      if (!externalAudioOverride.disabled) {
        externalAudioOverride.onToggle();
      }
      return;
    }

    if (isPlayingAudio && audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
      setIsPlayingAudio(false);
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const baseFreq = signal.metadata.messageFreqHz ?? 20;
      const playbackScale = baseFreq < 80 ? 15 : 1;
      const sampleRate = Math.min(48000, Math.max(8000, Math.round(signal.fs * playbackScale)));
      const buf = ctx.createBuffer(1, signal.samples.length, sampleRate);
      const data = buf.getChannelData(0);

      let peak = 1e-6;
      for (let i = 0; i < signal.samples.length; i++) {
        const a = Math.abs(signal.samples[i]);
        if (a > peak) peak = a;
      }
      for (let i = 0; i < signal.samples.length; i++) {
        data[i] = (signal.samples[i] / peak) * 0.28;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(ctx.destination);
      src.start();
      setIsPlayingAudio(true);

      setTimeout(() => {
        if (audioCtxRef.current === ctx) {
          src.stop();
          void ctx.close();
          audioCtxRef.current = null;
          setIsPlayingAudio(false);
        }
      }, 2500);
    } catch {
      setIsPlayingAudio(false);
    }
  };

  const renderPlot = (domain: DomainType, heightClass: string, isCompact: boolean) => {
    switch (domain) {
      case 'time':
        return <TimeDomainPlot signal={signal} heightClass={heightClass} compact={isCompact} />;
      case 'frequency':
        return <FrequencyDomainPlot signal={signal} heightClass={heightClass} compact={isCompact} />;
      case 'phasor':
        return <PhasorDomainPlot signal={signal} heightClass={heightClass} compact={isCompact} />;
      case 'waterfall':
        return <WaterfallPlot signal={signal} heightClass={heightClass} compact={isCompact} />;
    }
  };

  const renderDomainCard = (domain: DomainType, heightClass: string, isCompact: boolean) => {
    const isThisExpanded = layoutMode === 'expanded' && primaryDomain === domain;
    return (
      <section
        key={domain}
        data-testid={`domain-panel-${domain}`}
        className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold text-[#13253b]">{domainMeta[domain].label}</h3>
          <button
            type="button"
            onClick={() => handleToggleExpand(domain)}
            title={isThisExpanded ? 'Restore 4-Domain Grid' : `Expand ${domainMeta[domain].label}`}
            aria-label={isThisExpanded ? `Collapse ${domainMeta[domain].label}` : `Expand ${domainMeta[domain].label}`}
            className="p-1.5 rounded border border-slate-200 bg-slate-50 text-slate-500 hover:text-[#163458] hover:border-slate-300 transition-colors shrink-0"
          >
            {isThisExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
        {renderPlot(domain, heightClass, isCompact)}
      </section>
    );
  };

  return (
    <div className="flex flex-col gap-3.5" data-testid="signal-analyzer-workspace">
      {!minimalToolbar && (
        <div className="bg-white border border-slate-300/90 rounded-xl p-3.5 shadow-2xs flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-[#163458]">{titlePrefix}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-700">f_s = {signal.fs} Hz</span>
                {signal.metadata.bandwidthHz !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-700">
                      BW ≈ {signal.metadata.bandwidthHz.toFixed(1)} Hz
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
                <h2 className="text-sm font-bold text-[#13253b] truncate">{signal.metadata.label}</h2>
                <span className="font-mono text-xs text-[#1d5bbf] truncate">{signal.metadata.equation}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {availableSignals && onSelectSignal && (
                <select
                  aria-label="Inspect signal connection"
                  value={selectedSignalId ?? signal.metadata.id}
                  onChange={(e) => onSelectSignal(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800"
                >
                  {availableSignals.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                data-testid="analyzer-listen-btn"
                disabled={externalAudioOverride?.disabled}
                onClick={handlePlayAudio}
                title={externalAudioOverride?.statusMessage ?? undefined}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                  (externalAudioOverride ? externalAudioOverride.isPlaying : isPlayingAudio)
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {(externalAudioOverride ? externalAudioOverride.isPlaying : isPlayingAudio) ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {externalAudioOverride
                    ? externalAudioOverride.isPlaying
                      ? 'Pause Audio'
                      : externalAudioOverride.label ?? 'Play Audio'
                    : isPlayingAudio
                      ? 'Stop Audio'
                      : 'Listen'}
                </span>
              </button>
            </div>
          </div>
          {externalAudioOverride?.statusMessage && (
            <div
              role="status"
              data-testid="audio-playback-notice"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900"
            >
              {externalAudioOverride.statusMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div
              className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg"
              role="tablist"
              aria-label="Signal domain selector"
            >
              {(['time', 'frequency', 'phasor', 'waterfall'] as DomainType[]).map((dom) => {
                const active =
                  layoutMode === 'grid'
                    ? false
                    : layoutMode === 'expanded'
                      ? primaryDomain === dom
                      : primaryDomain === dom || compareDomain === dom;
                return (
                  <button
                    key={dom}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleDomainClick(dom)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#163458] text-white'
                        : 'text-slate-700 hover:bg-white hover:text-[#163458]'
                    }`}
                  >
                    {domainMeta[dom].label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLayoutMode('grid')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  layoutMode === 'grid'
                    ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458]'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Grid2x2 className="w-3.5 h-3.5" />
                <span>All 4 Domains</span>
              </button>

              <button
                type="button"
                onClick={() => setLayoutMode('compare')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  layoutMode === 'compare'
                    ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458]'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>Compare 2</span>
              </button>

              {layoutMode !== 'grid' && (
                <button
                  type="button"
                  onClick={handleRestoreDefault}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white text-xs text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore</span>
                </button>
              )}
            </div>
          </div>

          {layoutMode === 'compare' && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
              <label className="flex items-center gap-1.5">
                <span>Left Panel:</span>
                <select
                  value={primaryDomain}
                  onChange={(e) => setPrimaryDomain(e.target.value as DomainType)}
                  className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-800"
                >
                  {(['time', 'frequency', 'phasor', 'waterfall'] as DomainType[]).map((d) => (
                    <option key={d} value={d}>
                      {domainMeta[d].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                <span>Right Panel:</span>
                <select
                  value={compareDomain}
                  onChange={(e) => setCompareDomain(e.target.value as DomainType)}
                  className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-800"
                >
                  {(['time', 'frequency', 'phasor', 'waterfall'] as DomainType[]).map((d) => (
                    <option key={d} value={d}>
                      {domainMeta[d].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      )}

      {/* Domain Viewport Grid / Expanded / Compare */}
      {layoutMode === 'grid' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {renderDomainCard('time', 'h-52', true)}
          {renderDomainCard('frequency', 'h-52', true)}
          {renderDomainCard('phasor', 'h-52', true)}
          {renderDomainCard('waterfall', 'h-52', true)}
        </div>
      )}

      {layoutMode === 'expanded' && (
        <div className="grid grid-cols-1 gap-3.5">
          {renderDomainCard(primaryDomain, 'h-[26rem]', false)}
        </div>
      )}

      {layoutMode === 'compare' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {renderDomainCard(primaryDomain, 'h-80', false)}
          {renderDomainCard(compareDomain, 'h-80', false)}
        </div>
      )}
    </div>
  );
};
