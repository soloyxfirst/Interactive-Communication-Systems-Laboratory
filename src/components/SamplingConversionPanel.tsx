import React, { useMemo, useState } from 'react';
import { ArrowRight, Binary, Download, FileSpreadsheet, Layers, Radio } from 'lucide-react';
import type { QuantizerMode, SamplerMode } from '../dsp/digital';
import { exportSignalAsCsv } from '../dsp/exportUtils';
import type { ConversionPipelineResult } from '../dsp/pipeline';
import type { SimulationParams } from '../dsp/types';
import { AUDIO_SAMPLE_RATE_PRESETS_HZ, formatFrequency } from '../utils/frequencyUnits';
import { TimeDomainPlot } from './charts/TimeDomainPlot';
import { FrequencyInputControl } from './FrequencyInputControl';

interface SamplingConversionPanelProps {
  params: SimulationParams;
  pipeline: ConversionPipelineResult;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
  onSendToTransmitter?: () => void;
}

type StageId = 'original' | 'sampled' | 'quantized' | 'pcm' | 'reconstructed';

export const SamplingConversionPanel: React.FC<SamplingConversionPanelProps> = ({
  params,
  pipeline,
  onUpdateParams,
  onSendToTransmitter,
}) => {
  const [activeStage, setActiveStage] = useState<StageId>('sampled');

  const samplingEnabled = params.samplingEnabled ?? true;
  const samplingMode: SamplerMode = params.samplingMode ?? 'sample-hold';
  const samplingFreqHz = params.samplingFreqHz ?? (params.waveform === 'audio-voice' ? params.audioSampleRateHz ?? 48000 : 256);
  const quantizationEnabled = params.quantizationEnabled ?? true;
  const quantizerBits = params.quantizerBits ?? 4;
  const quantizerMode: QuantizerMode = params.quantizerMode ?? 'uniform';
  const pcmEncodingEnabled = params.pcmEncodingEnabled ?? true;

  const sampler = pipeline.samplerResult;
  const quant = pipeline.quantizerResult;
  const pcm = pipeline.pcmResult;

  const stageSignal = useMemo(() => {
    switch (activeStage) {
      case 'original':
        return pipeline.originalSignal;
      case 'sampled':
        return pipeline.sampledSignal;
      case 'quantized':
        return pipeline.quantizedSignal;
      case 'pcm':
        return pipeline.pcmSignal;
      case 'reconstructed':
        return pipeline.recoveredSignal;
    }
  }, [activeStage, pipeline]);

  const sampleRows = useMemo(() => {
    if (!sampler) return [];
    const maxRows = 12;
    return sampler.sampledInstants.slice(0, maxRows).map((idx, n) => ({
      n,
      idx,
      tMs: ((pipeline.originalSignal.time[idx] ?? idx / pipeline.originalSignal.fs) * 1000).toFixed(2),
      raw: pipeline.originalSignal.samples[idx] ?? 0,
      quantized: quant ? quant.quantized[idx] ?? 0 : null,
      code:
        pcm && quant
          ? Math.max(0, Math.min((1 << quantizerBits) - 1, quant.indices[idx] ?? 0))
              .toString(2)
              .padStart(quantizerBits, '0')
          : null,
    }));
  }, [sampler, quant, pcm, pipeline.originalSignal, quantizerBits]);

  const stages: Array<{ id: StageId; label: string; enabled: boolean }> = [
    { id: 'original', label: '1. Original', enabled: true },
    { id: 'sampled', label: '2. Sampling', enabled: samplingEnabled },
    { id: 'quantized', label: '3. Quantization', enabled: quantizationEnabled },
    { id: 'pcm', label: '4. PCM Bits', enabled: pcmEncodingEnabled },
    { id: 'reconstructed', label: '5. Reconstructed', enabled: true },
  ];

  const isAudioInput = params.waveform === 'audio-voice';

  return (
    <section
      data-testid="sampling-conversion-window"
      className="bg-white border-2 border-[#1d5bbf]/40 rounded-xl p-4 shadow-sm flex flex-col gap-3.5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#eef5ff] text-[#1d5bbf] flex items-center justify-center">
            <Binary className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-[14px] font-bold text-[#13253b]">
              Sampling &amp; Digital Conversion Window (ADC / PCM Pipeline)
            </h2>
            <p className="text-[11px] text-slate-500">
              Performs real numerical sampling, quantization, and binary PCM encoding before passing bits to the digital transmitter.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportSignalAsCsv(stageSignal, `adc_${activeStage}_stage.csv`)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          {onSendToTransmitter && (
            <button
              type="button"
              data-testid="send-to-digital-tx-btn"
              onClick={onSendToTransmitter}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#163458] hover:bg-[#1d5bbf] text-white text-xs font-semibold"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Pass to Digital Transmitter</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Stage Pipeline Selector + Enable/Disable Toggles */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {stages.map((st, idx) => {
          const active = activeStage === st.id;
          return (
            <button
              key={st.id}
              type="button"
              data-testid={`sampling-stage-${st.id}`}
              onClick={() => setActiveStage(st.id)}
              className={`px-2.5 py-2 rounded-lg border text-left transition-all flex items-center justify-between gap-1 ${
                active
                  ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-bold shadow-xs'
                  : st.enabled
                    ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    : 'border-dashed border-slate-300 bg-slate-50 text-slate-400'
              }`}
            >
              <span className="text-[11px] truncate">{st.label}</span>
              {idx < stages.length - 1 && (
                <ArrowRight className="w-3 h-3 shrink-0 opacity-60 hidden sm:block" />
              )}
            </button>
          );
        })}
      </div>

      {/* Controls Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#fafcfe] border border-slate-200 rounded-lg p-3">
        {/* Sampling Controls */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#163458] flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-[#1d5bbf]" />
              Sampling Stage
            </span>
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={samplingEnabled}
                onChange={(e) => onUpdateParams({ samplingEnabled: e.target.checked })}
                className="accent-[#1d5bbf]"
              />
              <span>Enabled</span>
            </label>
          </div>
          <FrequencyInputControl
            id="adc-sampling-fs"
            label="Sampling Frequency (F_s)"
            valueHz={samplingFreqHz}
            minHz={20}
            maxHz={192000}
            allowedUnits={['Hz', 'kHz']}
            presetsHz={isAudioInput ? AUDIO_SAMPLE_RATE_PRESETS_HZ : [128, 256, 512, 1024, 2048]}
            onChangeHz={(hz) => {
              onUpdateParams({
                samplingFreqHz: hz,
                ...(isAudioInput ? { audioSampleRateHz: hz } : {}),
              });
            }}
          />
          <select
            aria-label="Sampling mode"
            value={samplingMode}
            onChange={(e) => onUpdateParams({ samplingMode: e.target.value as SamplerMode })}
            className="px-2 py-1 rounded border border-slate-300 bg-white text-xs text-slate-800"
          >
            <option value="ideal">Ideal Impulse Sampling</option>
            <option value="natural">Natural Pulse Sampling</option>
            <option value="flat-top">Flat-Top PAM Sampling</option>
            <option value="sample-hold">Sample-and-Hold (Zero-Order)</option>
          </select>
        </div>

        {/* Quantization Controls */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#163458]">Quantization Stage</span>
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={quantizationEnabled}
                onChange={(e) => onUpdateParams({ quantizationEnabled: e.target.checked })}
                className="accent-[#1d5bbf]"
              />
              <span>Enabled</span>
            </label>
          </div>
          <label className="flex flex-col gap-1 text-xs text-slate-700">
            <div className="flex justify-between font-mono text-[11px]">
              <span>Resolution (n bits)</span>
              <span className="font-bold text-[#163458]">
                {quantizerBits} bits (L = {Math.pow(2, quantizerBits)} levels)
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={8}
              step={1}
              value={quantizerBits}
              onChange={(e) => onUpdateParams({ quantizerBits: parseInt(e.target.value, 10) })}
            />
          </label>
          <select
            aria-label="Quantization mode"
            value={quantizerMode}
            onChange={(e) => onUpdateParams({ quantizerMode: e.target.value as QuantizerMode })}
            className="px-2 py-1 rounded border border-slate-300 bg-white text-xs text-slate-800"
          >
            <option value="uniform">Uniform Mid-Tread</option>
            <option value="mid-rise">Uniform Mid-Rise</option>
            <option value="mid-tread">Mid-Tread (Zero-Level)</option>
            <option value="non-uniform">Non-Uniform μ-Law (μ=255)</option>
          </select>
        </div>

        {/* PCM Encoding & Metrics */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#163458]">Binary PCM Encoder</span>
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={pcmEncodingEnabled}
                onChange={(e) => onUpdateParams({ pcmEncodingEnabled: e.target.checked })}
                className="accent-[#1d5bbf]"
              />
              <span>Enabled</span>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono bg-white border border-slate-200 rounded p-2">
            <div>
              <span className="text-slate-500 block font-sans text-[10px]">Period T_s</span>
              <strong className="text-[#163458]">
                {sampler ? `${(sampler.samplePeriodSec * 1000).toFixed(2)} ms` : '—'}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block font-sans text-[10px]">Nyquist 2f_m</span>
              <strong className={sampler?.isAliased ? 'text-rose-600' : 'text-emerald-700'}>
                {sampler ? `${Math.round(sampler.nyquistHz)} Hz` : '—'}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block font-sans text-[10px]">Step Δ / SQNR</span>
              <strong className="text-[#163458]">
                {quant ? `${quant.stepSize.toFixed(2)}V / ${quant.sqnrDb.toFixed(1)}dB` : '—'}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block font-sans text-[10px]">Bit Rate R_b</span>
              <strong className="text-[#1d5bbf]">
                {pcm ? formatFrequency(pcm.bitRateBps, 1).replace('Hz', 'bps') : '—'}
              </strong>
            </div>
          </div>
          {sampler?.isAliased && (
            <div className="text-[10px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-1">
              Aliasing detected: F_s ({Math.round(sampler.effectiveFs)} Hz) ≤ 2·f_m ({Math.round(sampler.nyquistHz)} Hz)
            </div>
          )}
        </div>
      </div>

      {/* Active Stage Visualization */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-8 border border-slate-200 rounded-lg p-3 bg-[#fafcfe]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <div className="text-xs font-bold text-[#13253b]">{stageSignal.metadata.label}</div>
            <div className="text-[11px] font-mono text-[#1d5bbf]">
              {activeStage === 'pcm' && pcm
                ? `${pcm.bits.length} encoded bits`
                : `RMSE: ${pipeline.reconstructionRmse.toFixed(3)} · Rec SNR: ${pipeline.reconstructionSnrDb.toFixed(1)} dB`}
            </div>
          </div>
          <TimeDomainPlot signal={stageSignal} heightClass="h-48" compact />
        </div>

        {/* Sample Values & Binary PCM Readout */}
        <div className="lg:col-span-4 border border-slate-200 rounded-lg p-2.5 bg-white flex flex-col gap-2">
          <div className="text-[11px] font-bold text-[#163458] flex items-center justify-between">
            <span>Sample Values &amp; Binary Code</span>
            <span className="font-mono text-slate-500">{sampleRows.length} shown</span>
          </div>
          <div className="max-h-40 overflow-y-auto border border-slate-200 rounded">
            <table className="w-full text-[10.5px] font-mono border-collapse">
              <thead className="bg-slate-100 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-1.5 py-1 text-left">n</th>
                  <th className="px-1.5 py-1 text-right">t(ms)</th>
                  <th className="px-1.5 py-1 text-right">x[n]</th>
                  <th className="px-1.5 py-1 text-right">Q</th>
                  <th className="px-1.5 py-1 text-right">Bits</th>
                </tr>
              </thead>
              <tbody>
                {sampleRows.map((row) => (
                  <tr key={row.n} className="border-t border-slate-100">
                    <td className="px-1.5 py-0.5 text-slate-500">{row.n}</td>
                    <td className="px-1.5 py-0.5 text-right">{row.tMs}</td>
                    <td className="px-1.5 py-0.5 text-right text-[#1d5bbf]">{row.raw.toFixed(2)}</td>
                    <td className="px-1.5 py-0.5 text-right text-emerald-700">
                      {row.quantized !== null ? row.quantized.toFixed(2) : '—'}
                    </td>
                    <td className="px-1.5 py-0.5 text-right font-bold text-[#163458]">
                      {row.code ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pcm && pcm.bits.length > 0 && (
            <div className="bg-slate-900 text-sky-300 font-mono text-[10px] rounded px-2 py-1.5 break-all">
              PCM: {pcm.bitString.slice(0, 56)}
              {pcm.bits.length > 56 ? '…' : ''}
            </div>
          )}
        </div>
      </div>

      {/* Side-by-side PNG Export notice */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500 border-t border-slate-100 pt-2">
        <span>
          {isAudioInput
            ? `Audio mode active: RF carrier frequency is configured independently of audio sample rate (${formatFrequency(params.audioSampleRateHz ?? 48000)}).`
            : 'Adjust sampling frequency F_s relative to message frequency f_m to observe Nyquist compliance or aliasing.'}
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[#163458]">
          <Download className="w-3 h-3" />
          Bit Errors: {pipeline.bitErrors} · BER: {(pipeline.ber * 100).toFixed(2)}%
        </span>
      </div>
    </section>
  );
};
