import React from 'react';
import {
  Activity,
  ArrowRight,
  Radio,
  RotateCcw,
  Square,
  Triangle,
  Upload,
  Video,
  Volume2,
  Waves,
} from 'lucide-react';
import type {
  ChannelMedium,
  DemodulatorArchitecture,
  MessageWaveformType,
  ModulationType,
  ModulatorArchitecture,
  NoiseType,
  PowerAmpClass,
  SimulationParams,
  SystemBlockId,
  ToneConfig,
} from '../dsp/types';
import type { UploadedAudioAsset } from '../utils/audioUpload';
import { decodeUploadedAudioFile } from '../utils/audioUpload';
import type { UploadedVideoAsset } from '../utils/videoUpload';
import { NumericSliderControl, type NumericSliderControlProps } from './NumericSliderControl';
import { VideoUploadPanel } from './VideoUploadPanel';

interface ParameterPanelProps {
  params: SimulationParams;
  focusSection?: 'all' | 'source' | 'modulator' | 'channel' | 'demodulator' | 'block';
  selectedBlock?: SystemBlockId;
  headerTitle?: string;
  uploadedVideo?: UploadedVideoAsset | null;
  onAcceptAudio?: (asset: UploadedAudioAsset) => void;
  onAcceptVideo?: (asset: UploadedVideoAsset, waveformSamples: Float64Array) => void;
  onRemoveVideo?: () => void;
  onChange: (patch: Partial<SimulationParams>) => void;
  onReset: () => void;
}

export const ARCH_BY_MOD: Record<ModulationType, Array<{ id: ModulatorArchitecture; label: string }>> = {
  AM: [
    { id: 'am-standard', label: 'Conventional AM (Envelope)' },
    { id: 'am-square-law', label: 'Square-Law Modulator' },
    { id: 'am-switching', label: 'Switching Diode Modulator' },
  ],
  'DSB-SC': [
    { id: 'dsb-balanced', label: 'Balanced Modulator (M1/M2)' },
    { id: 'dsb-ring', label: 'Ring / Chopper Modulator' },
    { id: 'dsb-nonlinear', label: 'Non-Linear Modulator' },
  ],
  'DSB-LC': [{ id: 'dsb-lc-standard', label: 'DSB-LC Large-Carrier Generator' }],
  SSB: [
    { id: 'ssb-filter', label: 'Filter Method' },
    { id: 'ssb-hartley', label: 'Hartley Phase-Shift (Hilbert)' },
    { id: 'ssb-weaver', label: 'Weaver Phasing Method' },
  ],
  VSB: [{ id: 'vsb-shaping', label: 'VSB Shaping Filter' }],
  FM: [
    { id: 'fm-direct', label: 'Direct FM (Integrator / Reactance)' },
    { id: 'fm-armstrong', label: 'Indirect FM (Armstrong)' },
  ],
  PM: [
    { id: 'pm-direct', label: 'Direct Phase Modulator' },
    { id: 'pm-armstrong', label: 'Indirect PM (Armstrong)' },
  ],
  ASK: [{ id: 'digital-ask', label: 'ASK Amplitude Shift Keying' }],
  FSK: [{ id: 'digital-fsk', label: 'FSK Frequency Shift Keying' }],
  BPSK: [{ id: 'digital-bpsk', label: 'BPSK Binary Phase Shift Keying' }],
  DPSK: [{ id: 'digital-dpsk', label: 'DPSK Differential PSK' }],
  QPSK: [{ id: 'digital-qpsk', label: 'QPSK Quadrature PSK' }],
  PSK: [{ id: 'digital-qpsk', label: 'QPSK Quadrature PSK' }],
  QAM: [{ id: 'digital-qam', label: '16-QAM Constellation' }],
};

export type SliderRowProps = NumericSliderControlProps;

export const SliderRow: React.FC<SliderRowProps> = (props) => (
  <NumericSliderControl {...props} />
);

const WAVEFORM_BUTTONS: Array<{
  id: MessageWaveformType;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'sine', label: 'Sine', icon: Waves },
  { id: 'triangle', label: 'Triangle', icon: Triangle },
  { id: 'square', label: 'Square', icon: Square },
  { id: 'pulse', label: 'Pulse', icon: Activity },
  { id: 'audio-voice', label: 'Audio', icon: Volume2 },
  { id: 'video-scan', label: 'Video', icon: Video },
  { id: 'multitone', label: 'Multi-Tone', icon: Radio },
  { id: 'chirp', label: 'Chirp', icon: Activity },
];

export const ParameterPanel: React.FC<ParameterPanelProps> = ({
  params,
  focusSection = 'all',
  selectedBlock,
  headerTitle,
  uploadedVideo = null,
  onAcceptAudio,
  onAcceptVideo,
  onRemoveVideo,
  onChange,
  onReset,
}) => {
  const showSource =
    focusSection === 'all' ||
    focusSection === 'source' ||
    (focusSection === 'block' &&
      (selectedBlock === 'info-source' ||
        selectedBlock === 'input-transducer' ||
        selectedBlock === 'input-processing'));

  const showMod =
    focusSection === 'all' ||
    focusSection === 'modulator' ||
    (focusSection === 'block' &&
      (selectedBlock === 'modulator' || selectedBlock === 'transmitter'));

  const showChan =
    focusSection === 'all' ||
    focusSection === 'channel' ||
    (focusSection === 'block' &&
      (selectedBlock === 'channel' || selectedBlock === 'noise-generator'));

  const showDemod =
    focusSection === 'all' ||
    focusSection === 'demodulator' ||
    (focusSection === 'block' &&
      (selectedBlock === 'receiver' ||
        selectedBlock === 'demodulator' ||
        selectedBlock === 'output-processing' ||
        selectedBlock === 'destination'));

  const titleText =
    headerTitle ??
    (focusSection === 'source'
      ? 'Message Input'
      : focusSection === 'modulator'
        ? 'Modulator'
        : focusSection === 'channel'
          ? 'Channel'
          : focusSection === 'demodulator'
            ? 'Demodulator'
            : 'System Parameters');

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const asset = await decodeUploadedAudioFile(file);
      if (onAcceptAudio) {
        onAcceptAudio(asset);
      } else {
        onChange({
          waveform: 'audio-voice',
          customAudioSamples: asset.previewSamples,
          customAudioLabel: asset.fileName,
          audioSampleRateHz: asset.sampleRate,
        });
      }
    } catch {
      onChange({ waveform: 'audio-voice' });
    }
  };

  const updateTone = (toneIdx: 0 | 1 | 2, patch: Partial<ToneConfig>) => {
    const nextTones: [ToneConfig, ToneConfig, ToneConfig] = [
      { ...params.multitoneTones[0] },
      { ...params.multitoneTones[1] },
      { ...params.multitoneTones[2] },
    ];
    nextTones[toneIdx] = { ...nextTones[toneIdx], ...patch };
    onChange({ multitoneTones: nextTones });
  };

  const normalizedModType: ModulationType =
    params.modulationType === 'PSK' ? 'QPSK' : params.modulationType;

  return (
    <aside className="bg-white border border-slate-300/90 rounded-xl overflow-hidden shadow-2xs flex flex-col lg:h-full lg:min-h-0">
      {/* Solid Deep Navy Sidebar Header Bar */}
      <div className="bg-[#163458] text-white px-4 py-2.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ArrowRight className="w-3.5 h-3.5 text-sky-300 shrink-0" />
          <span>{titleText}</span>
        </div>
        <button
          type="button"
          onClick={onReset}
          title="Reset to default parameters"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[11px] font-medium text-white transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      <div className="p-4 flex flex-col gap-4 flex-1 min-h-0 lg:overflow-y-auto overscroll-contain">
        {/* 1. Message Input Controls */}
        {showSource && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              {WAVEFORM_BUTTONS.map(({ id, label, icon: Icon }) => {
                const active = params.waveform === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChange({ waveform: id })}
                    className={`px-2.5 py-2 rounded-lg border text-xs flex items-center gap-2 transition-colors ${
                      active
                        ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-semibold shadow-2xs'
                        : 'border-slate-300/80 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#1d5bbf]' : 'text-slate-500'}`} />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>

            {params.waveform === 'audio-voice' && (
              <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-700 cursor-pointer hover:bg-slate-100">
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                <span className="truncate">
                  {params.customAudioLabel ? `Loaded: ${params.customAudioLabel}` : 'Optional: Load WAV/MP3 Audio'}
                </span>
                <input type="file" accept="audio/*" onChange={handleAudioUpload} className="sr-only" />
              </label>
            )}

            {params.waveform === 'video-scan' && onAcceptVideo && onRemoveVideo && (
              <VideoUploadPanel
                uploadedVideo={uploadedVideo}
                sampleCount={params.sampleCount}
                onAcceptVideo={onAcceptVideo}
                onRemoveVideo={onRemoveVideo}
              />
            )}

            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#163458] pt-1 border-t border-slate-200">
              <ArrowRight className="w-3.5 h-3.5 text-[#1d5bbf]" />
              <span>{params.waveform === 'multitone' ? '3-Tone Multitone Parameters' : 'Parameters'}</span>
            </div>

            {params.waveform === 'multitone' ? (
              <div className="flex flex-col gap-3">
                <div className="rounded-lg border border-blue-200 bg-[#f5f9ff] px-2.5 py-2 text-[11px] font-mono text-[#163458]">
                  x(t) = Σ A_k cos(2π f_k t + φ_k)
                </div>

                {([0, 1, 2] as const).map((idx) => {
                  const tone = params.multitoneTones[idx];
                  const toneNum = idx + 1;
                  return (
                    <div
                      key={toneNum}
                      data-testid={`multitone-tone-${toneNum}`}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-[#163458]">
                        <span>Tone {toneNum}</span>
                        <span className="font-mono text-[11px] text-[#1d5bbf] tabular-nums">
                          {tone.amplitude.toFixed(1)}V · {tone.frequency}Hz · {tone.phaseDeg}°
                        </span>
                      </div>
                      <SliderRow
                        id={`param-tone-${toneNum}-amp`}
                        label={`Tone ${toneNum} Amplitude`}
                        value={tone.amplitude}
                        min={0.0}
                        max={3.0}
                        step={0.1}
                        unit="V"
                        affectedTarget={`Tone ${toneNum} & m(t)`}
                        onChange={(v) => updateTone(idx, { amplitude: v })}
                      />
                      <SliderRow
                        id={`param-tone-${toneNum}-freq`}
                        label={`Tone ${toneNum} Frequency`}
                        value={tone.frequency}
                        min={2}
                        max={120}
                        step={1}
                        unit="Hz"
                        affectedTarget={`Tone ${toneNum} & FFT`}
                        onChange={(v) => updateTone(idx, { frequency: v })}
                      />
                      <SliderRow
                        id={`param-tone-${toneNum}-phase`}
                        label={`Tone ${toneNum} Phase`}
                        value={tone.phaseDeg}
                        min={0}
                        max={360}
                        step={5}
                        unit="°"
                        affectedTarget={`Tone ${toneNum} Phasor`}
                        onChange={(v) => updateTone(idx, { phaseDeg: v })}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <>
                <SliderRow
                  id="param-msg-amp"
                  label="Amplitude (A_m)"
                  value={params.messageAmplitude}
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  unit="V"
                  affectedTarget="m(t) & s(t)"
                  onChange={(v) => onChange({ messageAmplitude: v })}
                />
                <SliderRow
                  id="param-msg-freq"
                  label="Frequency (f_m)"
                  value={params.messageFrequency}
                  min={5}
                  max={80}
                  step={1}
                  unit="Hz"
                  affectedTarget="m(t) & Spectrum"
                  onChange={(v) => onChange({ messageFrequency: v })}
                />
                <SliderRow
                  id="param-msg-phase"
                  label="Phase (φ_m)"
                  value={params.messagePhaseDeg}
                  min={0}
                  max={360}
                  step={5}
                  unit="°"
                  affectedTarget="m(t) Phasor"
                  onChange={(v) => onChange({ messagePhaseDeg: v })}
                />
              </>
            )}

            {params.waveform === 'pulse' && (
              <SliderRow
                id="param-duty"
                label="Pulse Duty Cycle"
                value={params.pulseDutyCycle * 100}
                min={10}
                max={90}
                step={5}
                unit="%"
                affectedTarget="m(t) Pulse"
                onChange={(v) => onChange({ pulseDutyCycle: v / 100 })}
              />
            )}

            <label className="flex items-center justify-between text-xs text-slate-700 pt-1">
              <span>FM Pre-Emphasis Boost</span>
              <input
                type="checkbox"
                checked={params.preEmphasisEnabled}
                onChange={(e) => onChange({ preEmphasisEnabled: e.target.checked })}
                className="accent-[#1d5bbf]"
              />
            </label>
          </div>
        )}

        {/* 2. Modulator & Transmitter Controls */}
        {showMod && (
          <div className={`flex flex-col gap-3 ${showSource ? 'border-t border-slate-200 pt-3' : ''}`}>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#163458]">
              <ArrowRight className="w-3.5 h-3.5 text-[#1d5bbf]" />
              <span>Modulator &amp; Carrier</span>
            </div>

            <div>
              <label htmlFor="param-mod-type" className="block text-xs text-slate-600 mb-1">
                Modulation Technique
              </label>
              <select
                id="param-mod-type"
                value={normalizedModType}
                onChange={(e) => {
                  const mod = e.target.value as ModulationType;
                  const defaultArch = ARCH_BY_MOD[mod][0].id;
                  onChange({ modulationType: mod, modulatorArch: defaultArch });
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
              >
                <optgroup label="Analog Modulation">
                  <option value="AM">Conventional AM</option>
                  <option value="DSB-SC">DSB-SC (Suppressed Carrier)</option>
                  <option value="DSB-LC">DSB-LC (Large Carrier)</option>
                  <option value="SSB">SSB (Single Sideband)</option>
                  <option value="VSB">VSB (Vestigial Sideband)</option>
                  <option value="FM">FM (Frequency Modulation)</option>
                  <option value="PM">PM (Phase Modulation)</option>
                </optgroup>
                <optgroup label="Digital Modulation">
                  <option value="ASK">ASK (Amplitude Shift Keying)</option>
                  <option value="FSK">FSK (Frequency Shift Keying)</option>
                  <option value="BPSK">BPSK (Binary PSK)</option>
                  <option value="DPSK">DPSK (Differential PSK)</option>
                  <option value="QPSK">QPSK (Quadrature PSK)</option>
                  <option value="QAM">16-QAM (Quadrature Amplitude)</option>
                </optgroup>
              </select>
            </div>

            <div>
              <label htmlFor="param-mod-arch" className="block text-xs text-slate-600 mb-1">
                Schematic Architecture
              </label>
              <select
                id="param-mod-arch"
                value={params.modulatorArch}
                onChange={(e) => onChange({ modulatorArch: e.target.value as ModulatorArchitecture })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
              >
                {(ARCH_BY_MOD[normalizedModType] ?? ARCH_BY_MOD.AM).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>

            {(normalizedModType === 'AM' || normalizedModType === 'DSB-LC') && (
              <SliderRow
                id="param-mu"
                label="Modulation Index (μ)"
                value={params.amModIndex}
                min={0.1}
                max={1.6}
                step={0.05}
                unit=""
                affectedTarget="s(t) Envelope"
                formula={params.amModIndex > 1 ? 'Warning: μ > 1 (Overmodulation)' : 'μ = k_a · A_m'}
                onChange={(v) => onChange({ amModIndex: v })}
              />
            )}

            {normalizedModType === 'SSB' && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-700">Selected Sideband</span>
                <div className="inline-flex rounded-lg border border-slate-300 p-0.5 bg-slate-100">
                  {(['USB', 'LSB'] as const).map((sb) => (
                    <button
                      key={sb}
                      type="button"
                      onClick={() => onChange({ ssbSideband: sb })}
                      className={`px-2.5 py-0.5 rounded text-xs font-mono ${
                        params.ssbSideband === sb ? 'bg-white text-[#163458] font-semibold shadow-2xs' : 'text-slate-600'
                      }`}
                    >
                      {sb}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(normalizedModType === 'FM' || normalizedModType === 'FSK') && (
              <SliderRow
                id="param-df"
                label="Freq Deviation (Δf)"
                value={params.fmFreqDeviation}
                min={10}
                max={180}
                step={2}
                unit="Hz"
                affectedTarget="s(t) Bandwidth"
                formula={`β = Δf/f_m = ${(params.fmFreqDeviation / params.messageFrequency).toFixed(2)}`}
                onChange={(v) => onChange({ fmFreqDeviation: v })}
              />
            )}

            {normalizedModType === 'PM' && (
              <SliderRow
                id="param-kp"
                label="Phase Sensitivity (k_p)"
                value={params.pmPhaseSensitivity}
                min={0.2}
                max={4.0}
                step={0.1}
                unit="rad/V"
                affectedTarget="s(t) Phase"
                formula={`Δφ = k_p·A_m = ${(params.pmPhaseSensitivity * params.messageAmplitude).toFixed(2)} rad`}
                onChange={(v) => onChange({ pmPhaseSensitivity: v })}
              />
            )}

            {(normalizedModType === 'ASK' ||
              normalizedModType === 'FSK' ||
              normalizedModType === 'BPSK' ||
              normalizedModType === 'DPSK' ||
              normalizedModType === 'QPSK' ||
              normalizedModType === 'QAM') && (
              <SliderRow
                id="param-bitrate"
                label="Symbol / Bit Rate (R_b)"
                value={params.bitRateBps}
                min={10}
                max={160}
                step={5}
                unit="bps"
                affectedTarget="s(t) Symbols"
                onChange={(v) => onChange({ bitRateBps: v })}
              />
            )}

            <SliderRow
              id="param-fc"
              label="Carrier Frequency (f_c)"
              value={params.carrierFrequency}
              min={100}
              max={900}
              step={10}
              unit="Hz"
              affectedTarget="c(t) & s(t)"
              onChange={(v) => onChange({ carrierFrequency: v })}
            />

            <SliderRow
              id="param-ac"
              label="Carrier Amplitude (A_c)"
              value={params.carrierAmplitude}
              min={0.5}
              max={4.0}
              step={0.1}
              unit="V"
              affectedTarget="c(t) & s(t)"
              onChange={(v) => onChange({ carrierAmplitude: v })}
            />

            <div className="pt-1 border-t border-slate-200 flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#163458]">
                <ArrowRight className="w-3.5 h-3.5 text-[#1d5bbf]" />
                <span>Power Amp</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Class A', 'Class B', 'Class C'] as PowerAmpClass[]).map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => onChange({ powerAmpClass: cls })}
                    className={`px-2 py-1 rounded border text-[11px] font-medium transition-colors ${
                      params.powerAmpClass === cls
                        ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-semibold'
                        : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {cls}
                  </button>
                ))}
              </div>
              <SliderRow
                id="param-pa-gain"
                label="Amplifier Gain"
                value={params.powerAmpGainDb}
                min={0}
                max={30}
                step={1}
                unit="dB"
                affectedTarget="s_TX(t)"
                onChange={(v) => onChange({ powerAmpGainDb: v })}
              />
            </div>
          </div>
        )}

        {/* 3. Channel & Noise Controls */}
        {showChan && (
          <div className={`flex flex-col gap-3 ${showSource || showMod ? 'border-t border-slate-200 pt-3' : ''}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#163458]">
                <ArrowRight className="w-3.5 h-3.5 text-[#1d5bbf]" />
                <span>Channel &amp; Noise</span>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={params.noiseEnabled}
                  onChange={(e) => onChange({ noiseEnabled: e.target.checked })}
                  className="accent-[#1d5bbf]"
                />
                <span>Inject Noise</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="param-medium" className="block text-xs text-slate-600 mb-1">
                  Medium
                </label>
                <select
                  id="param-medium"
                  value={params.channelMedium}
                  onChange={(e) => onChange({ channelMedium: e.target.value as ChannelMedium })}
                  className="w-full px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                >
                  <option value="wireless-fspl">Wireless FSPL</option>
                  <option value="coax-rg59">Coax RG-59</option>
                  <option value="cat5e">Cat5e UTP</option>
                  <option value="cat6">Cat6/Cat7</option>
                  <option value="fiber-smf">Single-Mode Fiber</option>
                </select>
              </div>

              <div>
                <label htmlFor="param-noise-type" className="block text-xs text-slate-600 mb-1">
                  Noise Type
                </label>
                <select
                  id="param-noise-type"
                  value={params.noiseType}
                  onChange={(e) => onChange({ noiseType: e.target.value as NoiseType })}
                  className="w-full px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                >
                  <option value="white">White Noise</option>
                  <option value="thermal">Thermal Noise</option>
                  <option value="pink">Pink Noise</option>
                  <option value="brown">Brownian (1/f²)</option>
                  <option value="blue">Blue (f)</option>
                  <option value="impulse">Impulse Bursts</option>
                </select>
              </div>
            </div>

            <SliderRow
              id="param-snr"
              label="Channel SNR"
              value={params.snrDb}
              min={-5}
              max={40}
              step={0.5}
              unit="dB"
              affectedTarget="r(t) & n(t)"
              onChange={(v) => onChange({ snrDb: v, useLinkBudgetSnr: false })}
            />

            {params.channelMedium === 'wireless-fspl' ? (
              <>
                <SliderRow
                  id="param-dist"
                  label="Distance (d)"
                  value={params.distanceKm}
                  min={0.2}
                  max={50}
                  step={0.2}
                  unit="km"
                  affectedTarget="Path Loss α"
                  onChange={(v) => onChange({ distanceKm: v })}
                />
                <SliderRow
                  id="param-rf-freq"
                  label="RF Link Freq"
                  value={params.rfCarrierFreqMHz}
                  min={50}
                  max={5000}
                  step={25}
                  unit="MHz"
                  affectedTarget="FSPL (dB)"
                  onChange={(v) => onChange({ rfCarrierFreqMHz: v })}
                />
              </>
            ) : (
              <SliderRow
                id="param-cable-len"
                label="Cable Length (L)"
                value={params.cableLengthM}
                min={5}
                max={1000}
                step={5}
                unit="m"
                affectedTarget="Cable Loss"
                onChange={(v) => onChange({ cableLengthM: v })}
              />
            )}

            <label className="flex items-center justify-between text-xs text-slate-700">
              <span>Multipath Delay Echo</span>
              <input
                type="checkbox"
                checked={params.multipathEnabled}
                onChange={(e) => onChange({ multipathEnabled: e.target.checked })}
                className="accent-[#1d5bbf]"
              />
            </label>
          </div>
        )}

        {/* 4. Receiver & Demodulator Controls */}
        {showDemod && (
          <div className={`flex flex-col gap-3 ${showSource || showMod || showChan ? 'border-t border-slate-200 pt-3' : ''}`}>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#163458]">
              <ArrowRight className="w-3.5 h-3.5 text-[#1d5bbf]" />
              <span>Receiver &amp; Demodulator</span>
            </div>

            <label className="flex items-center justify-between text-xs text-slate-700">
              <span>Match Transmitter Modulation</span>
              <input
                type="checkbox"
                checked={params.matchTxModulation}
                onChange={(e) => onChange({ matchTxModulation: e.target.checked })}
                className="accent-[#1d5bbf]"
              />
            </label>

            <div>
              <label htmlFor="param-demod-arch" className="block text-xs text-slate-600 mb-1">
                Demodulator Architecture
              </label>
              <select
                id="param-demod-arch"
                value={params.demodulatorArch}
                onChange={(e) =>
                  onChange({ demodulatorArch: e.target.value as DemodulatorArchitecture, matchTxModulation: false })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
              >
                <optgroup label="AM Demodulators">
                  <option value="am-envelope">AM Envelope Detector (D+RC)</option>
                  <option value="am-square-law">AM Square-Law Detector</option>
                  <option value="am-synchronous">AM Synchronous Detector</option>
                </optgroup>
                <optgroup label="DSB-SC / SSB / VSB">
                  <option value="dsb-coherent">Coherent Product Detector</option>
                  <option value="dsb-costas">Costas Loop (Carrier Recovery)</option>
                  <option value="ssb-coherent">SSB Coherent Detector</option>
                  <option value="vsb-coherent">VSB Coherent Detector</option>
                </optgroup>
                <optgroup label="FM Demodulators">
                  <option value="fm-slope">Simple Slope Detector</option>
                  <option value="fm-balanced-slope">Balanced Slope Detector</option>
                  <option value="fm-foster-seeley">Foster-Seeley Discriminator</option>
                  <option value="fm-ratio">Ratio Detector</option>
                  <option value="fm-zero-crossing">Zero-Crossing Detector</option>
                  <option value="fm-pll">Phase-Locked Loop (PLL)</option>
                </optgroup>
                <optgroup label="PM & Digital">
                  <option value="pm-phase-detector">PM Phase Detector</option>
                  <option value="pm-pll">PM PLL Demodulator</option>
                  <option value="digital-coherent">Digital Coherent I/Q</option>
                </optgroup>
              </select>
            </div>

            <SliderRow
              id="param-lpf-cut"
              label="Loop / Output LPF"
              value={params.lpfCutoffHz}
              min={15}
              max={250}
              step={5}
              unit="Hz"
              affectedTarget="m̂(t) Filtering"
              onChange={(v) => onChange({ lpfCutoffHz: v })}
            />

            {(params.demodulatorArch === 'am-envelope' ||
              params.modulationType === 'AM' ||
              params.modulationType === 'DSB-LC') && (
              <SliderRow
                id="param-rc"
                label="Envelope RC Time Const."
                value={params.rcTimeConstantMs}
                min={1}
                max={60}
                step={1}
                unit="ms"
                affectedTarget="Envelope RC"
                onChange={(v) => onChange({ rcTimeConstantMs: v })}
              />
            )}

            <SliderRow
              id="param-lo-phase"
              label="Phase Error Indicator"
              value={params.loPhaseErrorDeg}
              min={-90}
              max={90}
              step={5}
              unit="°"
              affectedTarget="LO Phase Sync"
              onChange={(v) => onChange({ loPhaseErrorDeg: v })}
            />

            <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={params.agcEnabled}
                  onChange={(e) => onChange({ agcEnabled: e.target.checked })}
                  className="accent-[#1d5bbf]"
                />
                <span>AGC Enabled</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={params.deEmphasisEnabled}
                  onChange={(e) => onChange({ deEmphasisEnabled: e.target.checked })}
                  className="accent-[#1d5bbf]"
                />
                <span>De-Emphasis</span>
              </label>
              <label className="flex items-center gap-1.5 col-span-2">
                <input
                  type="checkbox"
                  checked={params.superhetEnabled}
                  onChange={(e) => onChange({ superhetEnabled: e.target.checked })}
                  className="accent-[#1d5bbf]"
                />
                <span>Superheterodyne IF Stage</span>
              </label>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
