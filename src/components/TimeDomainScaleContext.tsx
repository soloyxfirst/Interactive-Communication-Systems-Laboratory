import React, { createContext, useCallback, useContext, useState } from 'react';

export type TimeDomainScaleMode = 'fixed' | 'auto';

interface TimeDomainScaleContextValue {
  scaleMode: TimeDomainScaleMode;
  maxAmplitudeV: number;
  setScaleMode: (mode: TimeDomainScaleMode) => void;
  setMaxAmplitudeV: (maxV: number) => void;
}

const TimeDomainScaleContext = createContext<TimeDomainScaleContextValue>({
  scaleMode: 'fixed',
  maxAmplitudeV: 10,
  setScaleMode: () => {},
  setMaxAmplitudeV: () => {},
});

export const TimeDomainScaleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [scaleMode, setScaleMode] = useState<TimeDomainScaleMode>('fixed');
  const [maxAmplitudeV, setMaxAmplitudeVRaw] = useState<number>(10);

  const setMaxAmplitudeV = useCallback((maxV: number) => {
    if (!Number.isFinite(maxV)) return;
    const clamped = Math.max(0.5, Math.min(200, maxV));
    setMaxAmplitudeVRaw(clamped);
  }, []);

  return (
    <TimeDomainScaleContext.Provider
      value={{ scaleMode, maxAmplitudeV, setScaleMode, setMaxAmplitudeV }}
    >
      {children}
    </TimeDomainScaleContext.Provider>
  );
};

export function useTimeDomainScale() {
  return useContext(TimeDomainScaleContext);
}
