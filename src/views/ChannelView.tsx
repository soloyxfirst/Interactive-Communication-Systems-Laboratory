import React, { useCallback, useMemo, useState } from 'react';
import { ArrowRight, Binary, RotateCcw, Waves } from 'lucide-react';
import { ChannelLinkPanel } from '../components/ChannelLinkPanel';
import { SliderRow } from '../components/ParameterPanel';
import { SignalAnalyzerWorkspace } from '../components/SignalAnalyzerWorkspace';
import { SignalFlowPlayer } from '../components/SignalFlowPlayer';
import { WirelessPropagationWorkspace } from '../components/channel/WirelessPropagationWorkspace';
import { computeTheoreticalBer, type ConversionPipelineResult } from '../dsp/pipeline';
import type {
  IonosphericCondition,
  IonosphericTimeOfDay,
  PropagationChannelModel,
} from '../dsp/propagation';
import type { ChannelMedium, NoiseType, SimulationParams, SimulationResult, VideoImpairmentMode } from '../dsp/types';
import type { UploadedAudioAsset } from '../utils/audioUpload';
import { getSignalFlowStages, type SignalFlowStage } from '../utils/signalFlowStages';
import type { UploadedVideoAsset } from '../utils/videoUpload';

interface ChannelViewProps {
  sim: SimulationResult;
  params: SimulationParams;
  pipeline?: ConversionPipelineResult;
  selectedSignalId: string;
  uploadedAudio?: UploadedAudioAsset | null;
  uploadedVideo?: UploadedVideoAsset | null;
  onSelectSignal: (signalId: string) => void;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
  onResetParams: () => void;
}

export const ChannelView: React.FC<ChannelViewProps> = ({
  sim,
  params,
  pipeline,
  selectedSignalId,
  uploadedAudio = null,
  uploadedVideo = null,
  onSelectSignal,
  onUpdateParams,
  onResetParams,
}) => {
  const [isPlayingFlow, setIsPlayingFlow] = useState(false);
  const channelStages = useMemo(
    () => getSignalFlowStages('channel', params.modulationType),
    [params.modulationType]
  );

  const activeSignal = sim.signals[selectedSignalId] ?? sim.signals.r_received;
  const availableSignals = [
    { id: 's_tx', label: 'Channel Input s_TX(t)' },
    { id: 's_attenuated', label: 'Attenuated Signal α·s(t)' },
    { id: 'n_channel', label: 'Additive Noise n(t)' },
    { id: 'r_received', label: 'Channel Output r(t) = αs(t) + n(t)' },
  ];

  const primaryNoiseTypes: Array<{ id: NoiseType; label: string }> = [
    { id: 'white', label: 'White Noise' },
    { id: 'pink', label: 'Pink Noise' },
    { id: 'thermal', label: 'Thermal Noise' },
    { id: 'brown', label: 'Brownian (1/f²)' },
    { id: 'impulse', label: 'Impulse Bursts' },
  ];

  const handleSelectStage = useCallback(
    (stage: SignalFlowStage) => {
      onSelectSignal(stage.signalId);
    },
    [onSelectSignal]
  );

  const handlePlaybackChange = useCallback((playing: boolean) => {
    setIsPlayingFlow(playing);
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch lg:flex-1 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Left Independent Scrollable Sidebar: Channel */}
      <aside
        data-testid="left-scroll-panel"
        className="lg:col-span-3 lg:h-full lg:min-h-0 bg-white border border-slate-300/90 rounded-xl overflow-hidden shadow-2xs flex flex-col"
      >
        <div className="bg-[#163458] text-white px-4 py-2.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ArrowRight className="w-3.5 h-3.5 text-sky-300" />
            <span>Channel</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetParams}
              title="Reset"
              className="p-1 rounded hover:bg-white/15 text-white"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <Waves className="w-4 h-4 text-sky-200" />
          </div>
        </div>

        <div className="p-4 flex flex-col gap-4 flex-1 min-h-0 lg:overflow-y-auto overscroll-contain">
          {/* IDEAL CHANNEL Mode Toggle */}
          <div
            className={`rounded-lg border p-2.5 flex flex-col gap-2 ${
              params.idealChannelEnabled
                ? 'border-emerald-300 bg-emerald-50/70'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <button
              type="button"
              data-testid="ideal-channel-toggle"
              onClick={() =>
                onUpdateParams({
                  idealChannelEnabled: !params.idealChannelEnabled,
                })
              }
              className={`w-full px-3 py-2 rounded-lg text-xs font-bold tracking-wide transition-colors border ${
                params.idealChannelEnabled
                  ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                  : 'bg-white text-[#163458] border-[#163458]/30 hover:bg-[#eef5ff]'
              }`}
            >
              {params.idealChannelEnabled ? 'IDEAL CHANNEL: ON' : 'IDEAL CHANNEL: OFF'}
            </button>
            <p className="text-[11px] text-slate-600 leading-snug">
              {params.idealChannelEnabled
                ? 'Noise, path loss, multipath, and bandwidth limiting are bypassed (r(t) = s_TX(t)).'
                : 'Non-ideal mode applies configured noise, attenuation, and bandwidth limits.'}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <div className="text-xs font-semibold text-[#163458]">Parameters</div>

            <div>
              <label htmlFor="ch-prop-model" className="block text-xs font-semibold text-[#163458] mb-1">
                Propagation Channel Model
              </label>
              <select
                id="ch-prop-model"
                data-testid="propagation-model-select"
                value={params.idealChannelEnabled ? 'ideal' : (params.propagationModel ?? 'awgn')}
                onChange={(e) => {
                  const nextModel = e.target.value as PropagationChannelModel;
                  onUpdateParams({
                    propagationModel: nextModel,
                    idealChannelEnabled: nextModel === 'ideal',
                  });
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#1d5bbf]/40 bg-[#eef5ff] text-xs font-semibold text-[#163458]"
              >
                <option value="ideal">1. Ideal Channel (No Loss / Noise)</option>
                <option value="fspl">2. Free-Space Path Loss (Friis)</option>
                <option value="obstructed">3. Obstructed / Shadowed Channel</option>
                <option value="reflection">4. Specular Reflection Channel</option>
                <option value="diffraction">5. Terrain Diffraction (Knife-Edge)</option>
                <option value="multipath-2d">6. 2D Multipath Reflection Channel</option>
                <option value="ionospheric">7. Ionospheric Skywave Channel</option>
                <option value="awgn">8. AWGN Channel</option>
                <option value="combined">9. Combined Channel Effects</option>
                <option value="rayleigh">10. Rayleigh Fading Channel (NLOS)</option>
                <option value="rician">11. Rician Fading Channel (LOS)</option>
              </select>
            </div>

            {/* Dynamic Propagation Model Controls */}
            {!params.idealChannelEnabled && params.propagationModel === 'ionospheric' && (
              <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-2.5 flex flex-col gap-2.5">
                <div className="text-[11px] font-bold text-[#163458]">Ionospheric Skywave Controls</div>
                <SliderRow
                  id="ch-iono-f"
                  label="HF Carrier Freq"
                  value={params.ionosphericParams?.carrierFreqMHz ?? 7.2}
                  min={2}
                  max={28}
                  step={0.2}
                  unit="MHz"
                  affectedTarget="MUF / D-Layer"
                  onChange={(v) =>
                    onUpdateParams({
                      ionosphericParams: { ...params.ionosphericParams, carrierFreqMHz: v },
                    })
                  }
                />
                <SliderRow
                  id="ch-iono-h"
                  label="Virtual Height"
                  value={params.ionosphericParams?.virtualHeightKm ?? 310}
                  min={100}
                  max={450}
                  step={5}
                  unit="km"
                  affectedTarget="Slant Delay"
                  onChange={(v) =>
                    onUpdateParams({
                      ionosphericParams: { ...params.ionosphericParams, virtualHeightKm: v },
                    })
                  }
                />
                <SliderRow
                  id="ch-iono-d"
                  label="Ground Distance"
                  value={params.ionosphericParams?.rxDistanceKm ?? 950}
                  min={150}
                  max={3200}
                  step={25}
                  unit="km"
                  affectedTarget="Incidence θ_i"
                  onChange={(v) =>
                    onUpdateParams({
                      ionosphericParams: { ...params.ionosphericParams, rxDistanceKm: v },
                    })
                  }
                />
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <select
                    value={params.ionosphericParams?.condition ?? 'moderate'}
                    onChange={(e) =>
                      onUpdateParams({
                        ionosphericParams: {
                          ...params.ionosphericParams,
                          condition: e.target.value as IonosphericCondition,
                        },
                      })
                    }
                    className="px-1.5 py-1 rounded border border-slate-300 bg-white"
                  >
                    <option value="quiet">Quiet</option>
                    <option value="moderate">Moderate</option>
                    <option value="disturbed">Disturbed</option>
                  </select>
                  <select
                    value={params.ionosphericParams?.timeOfDay ?? 'day'}
                    onChange={(e) =>
                      onUpdateParams({
                        ionosphericParams: {
                          ...params.ionosphericParams,
                          timeOfDay: e.target.value as IonosphericTimeOfDay,
                        },
                      })
                    }
                    className="px-1.5 py-1 rounded border border-slate-300 bg-white"
                  >
                    <option value="day">Day</option>
                    <option value="night">Night</option>
                  </select>
                </div>
              </div>
            )}

            {!params.idealChannelEnabled && params.propagationModel === 'multipath-2d' && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-2.5 flex flex-col gap-2.5">
                <div className="text-[11px] font-bold text-[#163458]">2D Multipath Controls</div>
                <SliderRow
                  id="ch-mp-rxx"
                  label="RX X Position"
                  value={params.multipath2DParams?.rx?.x ?? 490}
                  min={150}
                  max={570}
                  step={0.1}
                  unit="m"
                  affectedTarget="Phase & Delay"
                  onChange={(v) =>
                    onUpdateParams({
                      multipath2DParams: {
                        ...params.multipath2DParams,
                        rx: { x: v, y: params.multipath2DParams?.rx?.y ?? 24 },
                      },
                    })
                  }
                />
                <SliderRow
                  id="ch-mp-refl"
                  label="Ground |Γ|"
                  value={params.multipath2DParams?.groundReflectionCoeff ?? 0.55}
                  min={0.1}
                  max={0.98}
                  step={0.02}
                  unit=""
                  affectedTarget="Echo Strength"
                  onChange={(v) =>
                    onUpdateParams({
                      multipath2DParams: {
                        ...params.multipath2DParams,
                        groundReflectionCoeff: v,
                      },
                    })
                  }
                />
                <SliderRow
                  id="ch-mp-max"
                  label="Max Reflections"
                  value={params.multipath2DParams?.maxReflections ?? 2}
                  min={0}
                  max={2}
                  step={1}
                  unit=""
                  affectedTarget="Ray Count"
                  onChange={(v) =>
                    onUpdateParams({
                      multipath2DParams: {
                        ...params.multipath2DParams,
                        maxReflections: Math.round(v),
                      },
                    })
                  }
                />
              </div>
            )}

            {!params.idealChannelEnabled && (params.propagationModel === 'rayleigh' || params.propagationModel === 'rician') && (
              <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-2.5 flex flex-col gap-2.5">
                <div className="text-[11px] font-bold text-[#163458]">
                  {params.propagationModel === 'rayleigh' ? 'Rayleigh Fading (NLOS)' : 'Rician Fading (LOS)'}
                </div>
                {params.propagationModel === 'rician' && (
                  <SliderRow
                    id="ch-ric-k"
                    label="Rician K-Factor"
                    value={params.ricianKFactorDb ?? 6}
                    min={-6}
                    max={20}
                    step={1}
                    unit="dB"
                    affectedTarget="LOS Dominance"
                    onChange={(v) => onUpdateParams({ ricianKFactorDb: v })}
                  />
                )}
                <SliderRow
                  id="ch-fad-fd"
                  label="Doppler Spread"
                  value={params.rayleighDopplerHz ?? 18}
                  min={2}
                  max={60}
                  step={2}
                  unit="Hz"
                  affectedTarget="Fade Rate"
                  onChange={(v) => onUpdateParams({ rayleighDopplerHz: v })}
                />
              </div>
            )}

            <div>
              <label htmlFor="ch-medium" className="block text-xs text-slate-600 mb-1">
                Physical Medium
              </label>
              <select
                id="ch-medium"
                value={params.channelMedium}
                onChange={(e) => onUpdateParams({ channelMedium: e.target.value as ChannelMedium })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
              >
                <option value="wireless-fspl">Wireless Free-Space (FSPL)</option>
                <option value="coax-rg59">Coaxial Cable (RG-59)</option>
                <option value="cat5e">Cat5e UTP Wiring</option>
                <option value="cat6">Cat6 / Cat7 Cabling</option>
                <option value="fiber-smf">Single-Mode Optical Fiber</option>
              </select>
            </div>

            {params.channelMedium === 'wireless-fspl' ? (
              <SliderRow
                id="ch-dist"
                label="Distance (d)"
                value={params.distanceKm}
                min={0.2}
                max={50}
                step={0.2}
                unit="km"
                affectedTarget="Path Loss α"
                onChange={(v) => onUpdateParams({ distanceKm: v })}
              />
            ) : (
              <SliderRow
                id="ch-cable-m"
                label="Cable Length (L)"
                value={params.cableLengthM}
                min={10}
                max={1000}
                step={10}
                unit="m"
                affectedTarget="Cable Loss"
                onChange={(v) => onUpdateParams({ cableLengthM: v })}
              />
            )}

            <SliderRow
              id="ch-temp"
              label="Temperature (T)"
              value={params.temperatureK}
              min={77}
              max={600}
              step={5}
              unit="K"
              affectedTarget="Thermal Noise"
              onChange={(v) => onUpdateParams({ temperatureK: v })}
            />

            <SliderRow
              id="ch-snr"
              label="Target SNR"
              value={params.snrDb}
              min={-5}
              max={40}
              step={0.5}
              unit="dB"
              affectedTarget="r(t) & n(t)"
              onChange={(v) => onUpdateParams({ snrDb: v, useLinkBudgetSnr: false })}
            />
          </div>

          <div className="flex flex-col gap-2 border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#163458]">Noise Type</span>
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={params.noiseEnabled}
                  onChange={(e) => onUpdateParams({ noiseEnabled: e.target.checked })}
                  className="accent-[#1d5bbf]"
                />
                <span>Active</span>
              </label>
            </div>
            <div className="flex flex-col gap-1.5">
              {primaryNoiseTypes.map((nt) => {
                const active = params.noiseType === nt.id;
                return (
                  <button
                    key={nt.id}
                    type="button"
                    onClick={() => onUpdateParams({ noiseType: nt.id })}
                    className="flex items-center gap-2 text-xs text-left py-0.5 text-slate-700 hover:text-[#163458]"
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                        active ? 'border-[#1d5bbf]' : 'border-slate-400'
                      }`}
                    >
                      {active && <span className="w-2 h-2 rounded-full bg-[#1d5bbf]" />}
                    </span>
                    <span className={active ? 'font-semibold text-[#163458]' : ''}>{nt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-slate-200 pt-3">
            <div className="text-xs font-semibold text-[#163458]">Losses</div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-1.5 text-slate-700">
                <input
                  type="checkbox"
                  checked={params.cableLengthM > 0}
                  onChange={(e) => onUpdateParams({ cableLengthM: e.target.checked ? 50 : 0 })}
                  className="accent-[#1d5bbf]"
                />
                <span>Cable Loss</span>
              </label>
              <span className="px-2 py-0.5 rounded border border-slate-300 font-mono text-[11px] bg-white">
                {sim.metrics.linkBudget.cableLossDb.toFixed(1)} dB
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-1.5 text-slate-700">
                <input
                  type="checkbox"
                  checked={params.atmosphericLossDb > 0}
                  onChange={(e) => onUpdateParams({ atmosphericLossDb: e.target.checked ? 1.2 : 0 })}
                  className="accent-[#1d5bbf]"
                />
                <span>Atmospheric Loss</span>
              </label>
              <span className="px-2 py-0.5 rounded border border-slate-300 font-mono text-[11px] bg-white">
                {params.atmosphericLossDb.toFixed(1)} dB
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-200 pt-3">
            <div className="text-xs font-semibold text-[#163458]">Gain</div>
            <SliderRow
              id="ch-gt"
              label="Transmitter Gain (G_t)"
              value={params.txAntennaGainDbi}
              min={0}
              max={35}
              step={1}
              unit="dBi"
              affectedTarget="Link Budget P_r"
              onChange={(v) => onUpdateParams({ txAntennaGainDbi: v })}
            />
            <SliderRow
              id="ch-gr"
              label="Receiver Gain (G_r)"
              value={params.rxAntennaGainDbi}
              min={0}
              max={35}
              step={1}
              unit="dBi"
              affectedTarget="Link Budget P_r"
              onChange={(v) => onUpdateParams({ rxAntennaGainDbi: v })}
            />
          </div>

          <div className="flex flex-col gap-2.5 border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#163458]">Bandwidth Limit</span>
              <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(params.channelBandwidthHz)}
                  onChange={(e) =>
                    onUpdateParams({
                      channelBandwidthHz: e.target.checked ? 500 : undefined,
                    })
                  }
                  className="accent-[#1d5bbf]"
                />
                <span>Active</span>
              </label>
            </div>
            {params.channelBandwidthHz && (
              <SliderRow
                id="ch-bw"
                label="Passband BW"
                value={params.channelBandwidthHz}
                min={80}
                max={1800}
                step={20}
                unit="Hz"
                affectedTarget="Channel FFT Filter"
                onChange={(v) => onUpdateParams({ channelBandwidthHz: v })}
              />
            )}
          </div>

          <div className="flex flex-col gap-2.5 border-t border-slate-200 pt-3">
            <div className="text-xs font-semibold text-[#163458]">Noise Seed & Video Model</div>
            <SliderRow
              id="ch-seed"
              label="Noise Seed"
              value={params.noiseSeed}
              min={1}
              max={9999}
              step={1}
              unit=""
              affectedTarget="Reproducible n(t)"
              onChange={(v) => onUpdateParams({ noiseSeed: Math.round(v) })}
            />
            <div>
              <label htmlFor="ch-video-impair" className="block text-xs text-slate-600 mb-1">
                Video Impairment Model
              </label>
              <select
                id="ch-video-impair"
                value={params.videoImpairmentMode ?? 'pixel-noise'}
                onChange={(e) =>
                  onUpdateParams({ videoImpairmentMode: e.target.value as VideoImpairmentMode })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
              >
                <option value="pixel-noise">Pixel Noise (AWGN)</option>
                <option value="bit-errors">Bit Errors (Byte Flipping)</option>
                <option value="packet-loss">Packet Loss (Macroblock Drop)</option>
                <option value="frame-degradation">Frame Degradation (Blur + Tear)</option>
              </select>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Independent Scrollable Column */}
      <div
        data-testid="right-scroll-panel"
        className="lg:col-span-9 lg:h-full lg:overflow-y-auto lg:min-h-0 overscroll-contain flex flex-col gap-4 lg:pr-1"
      >
        <SignalFlowPlayer
          title="Channel Propagation Flow"
          stages={channelStages}
          activeSignalId={activeSignal.metadata.id}
          onSelectStage={handleSelectStage}
          onPlayingStateChange={handlePlaybackChange}
        />

        <div className="shrink-0">
          <ChannelLinkPanel
            params={params}
            sim={sim}
            selectedSignalId={activeSignal.metadata.id}
            isPlayingFlow={isPlayingFlow}
            onSelectSignal={onSelectSignal}
            onUpdateParams={onUpdateParams}
          />
        </div>

        <WirelessPropagationWorkspace
          params={params}
          sim={sim}
          onUpdateParams={onUpdateParams}
        />

        {/* Educational Channel Metrics Summary (Ideal vs. Non-Ideal) */}
        <section
          data-testid="channel-comparison-metrics"
          className="bg-white border border-slate-300/90 rounded-xl px-4 py-3 shadow-2xs grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs shrink-0"
        >
          {(() => {
            const sigArr = sim.signals.s_attenuated?.samples ?? sim.signals.s_tx.samples;
            const nArr = sim.signals.n_channel?.samples;
            let pSig = 0;
            let pNoise = 0;
            for (let i = 0; i < sigArr.length; i++) pSig += sigArr[i] * sigArr[i];
            pSig /= Math.max(1, sigArr.length);
            if (nArr) {
              for (let i = 0; i < nArr.length; i++) pNoise += nArr[i] * nArr[i];
              pNoise /= Math.max(1, nArr.length);
            }
            const berVal =
              params.idealChannelEnabled || !params.noiseEnabled
                ? 0
                : computeTheoreticalBer(params.modulationType, params.snrDb);
            return (
              <>
                <div>
                  <span className="text-[10px] uppercase tracking-wide text-slate-500 block">Channel Mode</span>
                  <strong className={params.idealChannelEnabled ? 'text-emerald-700' : 'text-amber-700'}>
                    {params.idealChannelEnabled ? 'IDEAL' : 'NON-IDEAL'}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wide text-slate-500 block">Signal Power</span>
                  <strong className="font-mono text-[#163458]">{pSig.toFixed(4)} W</strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wide text-slate-500 block">Noise Power</span>
                  <strong className="font-mono text-[#163458]">{pNoise.toExponential(2)} W</strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wide text-slate-500 block">Effective SNR</span>
                  <strong className="font-mono text-[#1d5bbf]">
                    {params.idealChannelEnabled ? '∞ dB' : `${sim.metrics.preDetectionSnrDb.toFixed(1)} dB`}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wide text-slate-500 block">RX RMSE / BER</span>
                  <strong className="font-mono text-[#163458]">
                    {sim.metrics.reconstructionRmse.toFixed(3)} · {berVal.toExponential(1)}
                  </strong>
                </div>
              </>
            );
          })()}
        </section>

        {(['ASK', 'FSK', 'BPSK', 'DPSK', 'QPSK', 'PSK', 'QAM'].includes(params.modulationType) ||
          params.inputMode === 'digital') && (
          <section
            data-testid="channel-digital-metrics"
            className="bg-white border border-slate-300/90 rounded-xl px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2 font-bold text-[#13253b]">
              <Binary className="w-4 h-4 text-[#1d5bbf]" />
              <span>Digital Channel Link Performance ({params.modulationType})</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] tabular-nums text-slate-700">
              <span>
                Theoretical BER:{' '}
                <strong className="text-[#1d5bbf]">
                  {(params.idealChannelEnabled || !params.noiseEnabled
                    ? 0
                    : computeTheoreticalBer(params.modulationType, params.snrDb)
                  ).toExponential(2)}
                </strong>
              </span>
              {pipeline?.pcmResult && (
                <span>
                  PCM Bit Errors:{' '}
                  <strong className={pipeline.bitErrors > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                    {pipeline.bitErrors} / {pipeline.pcmResult.bits.length}
                  </strong>
                </span>
              )}
              {(uploadedAudio || uploadedVideo) && (
                <span className="text-slate-500">
                  Media Linked: {uploadedVideo ? 'Video + Audio' : 'Audio'}
                </span>
              )}
            </div>
          </section>
        )}

        <SignalAnalyzerWorkspace
          signal={activeSignal}
          availableSignals={availableSignals}
          selectedSignalId={activeSignal.metadata.id}
          onSelectSignal={onSelectSignal}
          titlePrefix="Channel Signal Probe"
        />
      </div>
    </div>
  );
};
