import React, { useEffect, useState } from 'react';
import {
  formatFrequency,
  fromHz,
  pickBestUnit,
  toHz,
  type FrequencyUnit,
} from '../utils/frequencyUnits';

interface FrequencyInputControlProps {
  id: string;
  label: string;
  valueHz: number;
  minHz?: number;
  maxHz?: number;
  allowedUnits?: FrequencyUnit[];
  presetsHz?: number[];
  helperText?: string;
  onChangeHz: (nextHz: number) => void;
}

export const FrequencyInputControl: React.FC<FrequencyInputControlProps> = ({
  id,
  label,
  valueHz,
  minHz = 1,
  maxHz = 100e9,
  allowedUnits = ['Hz', 'kHz', 'MHz', 'GHz'],
  presetsHz,
  helperText,
  onChangeHz,
}) => {
  const [unit, setUnit] = useState<FrequencyUnit>(() => {
    const best = pickBestUnit(valueHz);
    return allowedUnits.includes(best) ? best : allowedUnits[0];
  });
  const [draft, setDraft] = useState<string>(() => {
    const best = pickBestUnit(valueHz);
    const activeUnit = allowedUnits.includes(best) ? best : allowedUnits[0];
    return String(Number(fromHz(valueHz, activeUnit).toPrecision(5)));
  });

  useEffect(() => {
    setDraft(String(Number(fromHz(valueHz, unit).toPrecision(5))));
  }, [valueHz, unit]);

  const commit = (raw: string, nextUnit: FrequencyUnit = unit) => {
    const parsed = Number(raw.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setDraft(String(Number(fromHz(valueHz, nextUnit).toPrecision(5))));
      return;
    }
    const clampedHz = Math.max(minHz, Math.min(maxHz, toHz(parsed, nextUnit)));
    onChangeHz(clampedHz);
    setDraft(String(Number(fromHz(clampedHz, nextUnit).toPrecision(5))));
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-slate-700">
          {label}
        </label>
        <span className="text-[10px] font-mono text-slate-500 tabular-nums">
          {formatFrequency(valueHz)}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <input
          id={id}
          data-testid={`${id}-input`}
          type="number"
          step="any"
          min={0}
          value={draft}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            const parsed = Number(raw);
            if (Number.isFinite(parsed) && parsed > 0) {
              const hz = toHz(parsed, unit);
              if (hz >= minHz && hz <= maxHz) {
                onChangeHz(hz);
              }
            }
          }}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit(draft);
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
          className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-mono font-semibold text-[#163458] text-right"
        />
        <select
          aria-label={`${label} unit`}
          data-testid={`${id}-unit`}
          value={unit}
          onChange={(e) => {
            const nextUnit = e.target.value as FrequencyUnit;
            setUnit(nextUnit);
            setDraft(String(Number(fromHz(valueHz, nextUnit).toPrecision(5))));
          }}
          className="px-2 py-1 rounded-lg border border-slate-300 bg-slate-50 text-xs font-mono font-semibold text-[#163458]"
        >
          {allowedUnits.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </div>
      {presetsHz && presetsHz.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {presetsHz.map((hz) => {
            const active = Math.abs(valueHz - hz) / Math.max(1, hz) < 0.005;
            return (
              <button
                key={hz}
                type="button"
                onClick={() => {
                  const best = pickBestUnit(hz);
                  const nextUnit = allowedUnits.includes(best) ? best : allowedUnits[0];
                  setUnit(nextUnit);
                  onChangeHz(hz);
                }}
                className={`px-1.5 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                  active
                    ? 'border-[#1d5bbf] bg-[#eef5ff] text-[#163458] font-semibold'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {formatFrequency(hz, 1)}
              </button>
            );
          })}
        </div>
      )}
      {helperText && (
        <p className="text-[10px] text-slate-500 leading-snug">{helperText}</p>
      )}
    </div>
  );
};
