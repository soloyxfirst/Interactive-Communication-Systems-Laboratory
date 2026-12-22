import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  clampNumericValue,
  formatNumericDisplay,
  parseAndValidateNumericInput,
} from '../utils/numericInput';
import { MathTex } from './MathTex';
import { useTimeDomainScale } from './TimeDomainScaleContext';

interface ParameterHighlightContextValue {
  activeParamId: string | null;
  activeLabel: string | null;
  activeTarget: string | null;
  notifyParamChange: (id: string, label: string, target?: string) => void;
}

const ParameterHighlightContext = createContext<ParameterHighlightContextValue>({
  activeParamId: null,
  activeLabel: null,
  activeTarget: null,
  notifyParamChange: () => {},
});

export const ParameterHighlightProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeParamId, setActiveParamId] = useState<string | null>(null);
  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const [activeTarget, setActiveTarget] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const notifyParamChange = useCallback((id: string, label: string, target?: string) => {
    setActiveParamId(id);
    setActiveLabel(label);
    setActiveTarget(target ?? null);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setActiveParamId(null);
      setActiveLabel(null);
      setActiveTarget(null);
      timerRef.current = null;
    }, 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return (
    <ParameterHighlightContext.Provider
      value={{ activeParamId, activeLabel, activeTarget, notifyParamChange }}
    >
      {children}
    </ParameterHighlightContext.Provider>
  );
};

export function useParameterHighlight() {
  return useContext(ParameterHighlightContext);
}

export interface NumericSliderControlProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  formula?: string;
  affectedTarget?: string;
  displayValueOverride?: string;
  allowEditableMax?: boolean;
  onChange: (v: number) => void;
}

export const NumericSliderControl: React.FC<NumericSliderControlProps> = ({
  id,
  label,
  value,
  min,
  max,
  step,
  unit,
  formula,
  affectedTarget,
  displayValueOverride,
  allowEditableMax,
  onChange,
}) => {
  const { activeParamId, notifyParamChange } = useParameterHighlight();
  const { maxAmplitudeV, setMaxAmplitudeV } = useTimeDomainScale();
  const [isFocused, setIsFocused] = useState(false);
  const autoEditableMax = allowEditableMax ?? (unit === 'V' && label.toLowerCase().includes('amplitude'));
  const syncWithTimeScale =
    autoEditableMax && (id.includes('msg-amp') || id === 'tx-ac' || id === 'param-ac');
  const [customMax, setCustomMax] = useState<number>(syncWithTimeScale ? maxAmplitudeV : max);
  const [maxDraft, setMaxDraft] = useState<string>(() =>
    String(syncWithTimeScale ? maxAmplitudeV : max)
  );
  const activeCeiling = syncWithTimeScale ? maxAmplitudeV : customMax;
  const effectiveMax = autoEditableMax ? Math.max(min + step, activeCeiling) : max;

  useEffect(() => {
    if (syncWithTimeScale) {
      setCustomMax(maxAmplitudeV);
      setMaxDraft(String(maxAmplitudeV));
    } else {
      setCustomMax(max);
      setMaxDraft(String(max));
    }
  }, [max, maxAmplitudeV, syncWithTimeScale]);

  const [draft, setDraft] = useState<string>(() => formatNumericDisplay(value, step));
  const [inputWarning, setInputWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!isFocused) {
      setDraft(formatNumericDisplay(value, step));
      setInputWarning(null);
    }
  }, [value, step, isFocused]);

  const isHighlighted = activeParamId === id || isFocused;

  const commitDraft = (raw: string) => {
    const parsed = Number(raw.trim());
    if (raw.trim() === '' || !Number.isFinite(parsed)) {
      setDraft(formatNumericDisplay(value, step));
      setInputWarning(null);
      return;
    }
    const clamped = clampNumericValue(parsed, min, effectiveMax, step);
    setDraft(formatNumericDisplay(clamped, step));
    setInputWarning(null);
    if (clamped !== value) {
      onChange(clamped);
      notifyParamChange(id, label, affectedTarget);
    }
  };

  const commitMaxDraft = (raw: string) => {
    const parsed = Number(raw.trim());
    if (!Number.isFinite(parsed) || parsed <= min) {
      setMaxDraft(String(effectiveMax));
      return;
    }
    const bounded = Math.min(200, Math.max(min + step, parsed));
    setCustomMax(bounded);
    setMaxDraft(String(bounded));
    if (syncWithTimeScale) {
      setMaxAmplitudeV(bounded);
    }
    if (value > bounded) {
      onChange(bounded);
    }
  };

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    const check = parseAndValidateNumericInput(raw, min, effectiveMax);
    if (check.valid && check.value !== undefined) {
      setInputWarning(null);
      onChange(check.value);
      notifyParamChange(id, label, affectedTarget);
    } else if (raw.trim() !== '' && raw.trim() !== '-' && raw.trim() !== '.') {
      setInputWarning(check.reason ?? null);
    } else {
      setInputWarning(null);
    }
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = parseFloat(e.target.value);
    if (!Number.isFinite(next)) return;
    setDraft(formatNumericDisplay(next, step));
    setInputWarning(null);
    onChange(next);
    notifyParamChange(id, label, affectedTarget);
  };

  const numberInputId = `${id}-num`;

  return (
    <div
      data-highlighted={isHighlighted ? 'true' : 'false'}
      className={`flex flex-col gap-1.5 rounded-lg p-2 -mx-2 border transition-all duration-150 ${
        isHighlighted
          ? 'border-[#1d5bbf] bg-[#eef5ff]/80 shadow-[0_0_0_2px_rgba(29,91,191,0.14)]'
          : 'border-transparent bg-transparent'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <label
          htmlFor={id}
          className={`font-medium flex items-center gap-1.5 min-w-0 transition-colors ${
            isHighlighted ? 'text-[#163458] font-semibold' : 'text-slate-700'
          }`}
        >
          {isHighlighted && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-[#1d5bbf] shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="truncate">{label}</span>
        </label>

        <div className="flex items-center gap-1 shrink-0">
          <input
            id={numberInputId}
            type="number"
            aria-label={`${label} numeric value`}
            min={min}
            max={effectiveMax}
            step={step}
            value={draft}
            onFocus={() => {
              setIsFocused(true);
              notifyParamChange(id, label, affectedTarget);
            }}
            onBlur={() => {
              setIsFocused(false);
              commitDraft(draft);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitDraft(draft);
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
            onChange={handleNumberChange}
            className={`w-[72px] px-1.5 py-0.5 rounded border text-right font-mono text-[11px] font-semibold tabular-nums transition-colors ${
              inputWarning
                ? 'border-rose-400 bg-rose-50 text-rose-800'
                : isHighlighted
                  ? 'border-[#1d5bbf] bg-white text-[#163458] ring-1 ring-[#1d5bbf]/30'
                  : 'border-slate-300 bg-white text-[#163458]'
            }`}
          />
          {unit && (
            <span className="text-[11px] font-mono text-slate-500 min-w-[24px]">{unit}</span>
          )}
        </div>
      </div>

      <input
        id={id}
        type="range"
        min={min}
        max={effectiveMax}
        step={step}
        value={Math.min(effectiveMax, Math.max(min, value))}
        onFocus={() => notifyParamChange(id, label, affectedTarget)}
        onChange={handleSliderChange}
        className="w-full"
      />

      <div className="flex items-center justify-between gap-2 text-[10px]">
        <div className="flex items-center gap-1 font-mono text-slate-500 tabular-nums">
          <span>{min}–</span>
          {autoEditableMax ? (
            <label className="inline-flex items-center gap-1">
              <span className="font-sans text-slate-600">{syncWithTimeScale ? 'Max:' : ''}</span>
              <input
                type="number"
                aria-label={`${label} maximum value`}
                data-testid={`${id}-max-input`}
                min={min + step}
                max={200}
                step={0.5}
                value={maxDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setMaxDraft(raw);
                  const parsed = Number(raw);
                  if (syncWithTimeScale && Number.isFinite(parsed) && parsed > min && parsed <= 200) {
                    setMaxAmplitudeV(parsed);
                  }
                }}
                onBlur={() => commitMaxDraft(maxDraft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitMaxDraft(maxDraft);
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
                className="w-12 px-1 py-0.2 rounded border border-slate-300 bg-white text-right text-[10px] font-mono text-[#163458]"
              />
              <span>{unit || ''} max</span>
            </label>
          ) : (
            <span>
              {effectiveMax}
              {unit ? ` ${unit}` : ''}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {inputWarning && <span className="font-medium text-rose-700">{inputWarning}</span>}
          {!inputWarning && displayValueOverride && (
            <span className="font-mono text-[#163458] font-semibold">
              Loop: {displayValueOverride}
            </span>
          )}
          {!inputWarning && isHighlighted && affectedTarget && (
            <span className="font-mono text-[#1d5bbf] font-semibold">
              Active → {affectedTarget}
            </span>
          )}
        </div>
      </div>

      {formula && (
        <div className="text-[11px] text-[#163458] bg-slate-50 border border-slate-200/80 rounded px-2 py-0.5">
          {formula.toLowerCase().includes('warning') ? (
            <span className="font-mono text-amber-700 font-semibold">{formula}</span>
          ) : (
            <MathTex math={formula} autoConvert />
          )}
        </div>
      )}
    </div>
  );
};
