import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, GitCompare } from 'lucide-react';
import { computeSpectrum } from '../../dsp/fft';
import {
  applyPropagationModelToSignal,
  type PropagationChannelModel,
} from '../../dsp/propagation';
import type { SimulationResult } from '../../dsp/types';
import { exportCsvRows } from '../../utils/propagationExport';

interface PropagationComparisonPanelProps {
  sim?: SimulationResult;
}

const COMPARE_MODELS: Array<{ id: PropagationChannelModel; label: string; color: string }> = [
  { id: 'ideal', label: 'Ideal Channel', color: '#059669' },
  { id: 'fspl', label: 'Free-Space (FSPL)', color: '#0284c7' },
  { id: 'ionospheric', label: 'Ionospheric Skywave', color: '#7c3aed' },
  { id: 'multipath-2d', label: '2D Multipath', color: '#d97706' },
  { id: 'rayleigh', label: 'Rayleigh Fading', color: '#dc2626' },
  { id: 'rician', label: 'Rician Fading (LOS)', color: '#1d5bbf' },
];

export const PropagationComparisonPanel: React.FC<PropagationComparisonPanelProps> = ({ sim }) => {
  const [distanceKm, setDistanceKm] = useState(2.0);
  const [freqMHz, setFreqMHz] = useState(900);
  const [snrDb, setSnrDb] = useState(20);
  const [noiseOn, setNoiseOn] = useState(true);
  const [rxX, setRxX] = useState(490);

  // Use the real active transmitter output s_TX(t) if available, otherwise synthesize a clean AM test signal
  const sourceTx = useMemo(() => {
    if (sim?.signals?.s_tx) return sim.signals.s_tx;
    const n = 512;
    const fs = 4096;
    const samples = new Float64Array(n);
    const time = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      time[i] = t;
      samples[i] = (1 + 0.7 * Math.cos(2 * Math.PI * 24 * t)) * Math.cos(2 * Math.PI * 240 * t);
    }
    return {
      samples,
      time,
      fs,
      metadata: { id: 's_tx', label: 'TX Signal s_TX(t)', equation: '', units: 'V', domainHint: 'passband' as const },
    };
  }, [sim]);

  const rows = useMemo(() => {
    return COMPARE_MODELS.map((m) => {
      const out = applyPropagationModelToSignal(sourceTx, m.id, {
        txPowerDbm: 20,
        txGainDbi: 2,
        rxGainDbi: 2,
        carrierFreqMHz: m.id === 'ionospheric' ? 7.2 : freqMHz,
        distanceKm,
        noiseEnabled: m.id === 'ideal' ? false : noiseOn,
        snrDb,
        noiseSeed: 42,
        ionospheric: { carrierFreqMHz: 7.2, rxDistanceKm: Math.max(400, distanceKm * 300), virtualHeightKm: 310 },
        multipath2D: { carrierFreqMHz: freqMHz, rx: { x: rxX, y: 24 } },
        ricianKFactorDb: 8,
      });

      const spec = computeSpectrum({
        samples: out.samples,
        time: sourceTx.time,
        fs: sourceTx.fs,
        metadata: { id: m.id, label: m.label, equation: '', units: 'V', domainHint: 'passband' },
      });

      let peak = 0;
      let rmsSq = 0;
      for (let i = 0; i < out.samples.length; i++) {
        const v = Math.abs(out.samples[i]);
        if (v > peak) peak = v;
        rmsSq += v * v;
      }
      const rms = Math.sqrt(rmsSq / Math.max(1, out.samples.length));
      return { meta: m, out, spec, peak, rms };
    });
  }, [sourceTx, distanceKm, freqMHz, snrDb, noiseOn, rxX]);

  const maxPeak = Math.max(0.5, ...rows.map((r) => r.peak));

  const wavePath = (arr: Float64Array) => {
    const step = Math.max(1, Math.floor(arr.length / 160));
    const pts: string[] = [];
    for (let i = 0; i < arr.length; i += step) {
      const x = (i / (arr.length - 1)) * 220;
      const y = 26 - (arr[i] / maxPeak) * 21;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const specPath = (mags: Float64Array) => {
    const nShow = Math.min(mags.length, 64);
    let mMax = 1e-4;
    for (let i = 0; i < nShow; i++) if (mags[i] > mMax) mMax = mags[i];
    const pts: string[] = [];
    for (let i = 0; i < nShow; i++) {
      const x = (i / (nShow - 1)) * 220;
      const y = 46 - (mags[i] / mMax) * 38;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const handleExportCsv = () => {
    exportCsvRows(
      'propagation-channel-comparison.csv',
      ['Model', 'RxPower_dBm', 'TotalLoss_dB', 'FadeDepth_dB', 'RMS_DelaySpread_ns', 'Output_Vrms', 'Summary'],
      rows.map((r) => [
        r.meta.label,
        r.out.receivedPowerDbm.toFixed(2),
        r.out.totalLossDb.toFixed(2),
        r.out.fadingDepthDb.toFixed(2),
        r.out.rmsDelaySpreadNs.toFixed(2),
        r.rms.toFixed(4),
        r.out.summary,
      ])
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitCompare className="w-4 h-4 text-[#1d5bbf]" />
          <h3 className="text-sm font-bold text-[#163458]">
            Real-Time Side-by-Side Comparison (Driven by Active TX Output s_TX(t))
          </h3>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#163458]"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      {/* Shared Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3 items-center">
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">Distance</span>
            <span className="font-mono">{distanceKm.toFixed(1)} km</span>
          </div>
          <input type="range" min={0.2} max={15} step={0.2} value={distanceKm} onChange={(e) => setDistanceKm(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">RF Carrier</span>
            <span className="font-mono">{freqMHz} MHz</span>
          </div>
          <input type="range" min={300} max={2400} step={50} value={freqMHz} onChange={(e) => setFreqMHz(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">RX X (Multipath)</span>
            <span className="font-mono">{rxX.toFixed(1)} m</span>
          </div>
          <input type="range" min={485} max={495} step={0.05} value={rxX} onChange={(e) => setRxX(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <div className="flex justify-between">
            <span className="font-semibold text-slate-700">SNR (Non-Ideal)</span>
            <span className="font-mono">{snrDb} dB</span>
          </div>
          <input type="range" min={0} max={35} step={1} value={snrDb} onChange={(e) => setSnrDb(Number(e.target.value))} className="accent-[#1d5bbf]" />
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
          <input type="checkbox" checked={noiseOn} onChange={(e) => setNoiseOn(e.target.checked)} className="accent-[#1d5bbf]" />
          <span>Include AWGN</span>
        </label>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {rows.map(({ meta, out, spec, rms }) => (
          <div key={meta.id} className="rounded-lg border border-slate-200 bg-white p-3 flex flex-col gap-2 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: meta.color }} />
                <span className="text-xs font-bold text-[#163458]">{meta.label}</span>
              </div>
              <span className="text-[11px] font-mono font-semibold text-slate-700">
                {out.receivedPowerDbm.toFixed(1)} dBm
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div className="border border-slate-100 rounded bg-slate-50 p-1">
                <div className="text-[9px] text-slate-500 font-mono">Waveform r(t)</div>
                <svg viewBox="0 0 220 52" className="w-full h-12">
                  <line x1={0} y1={26} x2={220} y2={26} stroke="#e2e8f0" />
                  <polyline fill="none" stroke={meta.color} strokeWidth={1.6} points={wavePath(out.samples)} />
                </svg>
              </div>
              <div className="border border-slate-100 rounded bg-slate-50 p-1">
                <div className="text-[9px] text-slate-500 font-mono">Spectrum |R(f)|</div>
                <svg viewBox="0 0 220 52" className="w-full h-12">
                  <line x1={0} y1={46} x2={220} y2={46} stroke="#e2e8f0" />
                  <polyline fill="none" stroke={meta.color} strokeWidth={1.6} points={specPath(spec.magnitudesLinear)} />
                </svg>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1 text-[10px] font-mono text-slate-700 pt-1 border-t border-slate-100">
              <div>Loss: <strong>{out.totalLossDb.toFixed(1)}dB</strong></div>
              <div>Fade: <strong>{out.fadingDepthDb.toFixed(1)}dB</strong></div>
              <div>Vrms: <strong>{rms.toFixed(2)}V</strong></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
