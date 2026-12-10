'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type PeriodPreset = 'current-month' | 'last-month' | 'last-3-months' | 'year' | 'custom';

export interface PeriodRange {
  start: string;
  end: string;
}

interface PeriodContextValue {
  preset: PeriodPreset;
  setPreset: (p: PeriodPreset) => void;
  range: PeriodRange;
  label: string;
}

const PeriodContext = createContext<PeriodContextValue | null>(null);

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeRange(preset: PeriodPreset, custom?: PeriodRange | null): PeriodRange {
  const now = new Date();
  if (preset === 'custom' && custom) return custom;
  if (preset === 'last-month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { start: toISO(start), end: toISO(end) };
  }
  if (preset === 'last-3-months') {
    const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    return { start: toISO(start), end: toISO(now) };
  }
  if (preset === 'year') {
    return { start: `${now.getFullYear()}-01-01`, end: toISO(now) };
  }
  return {
    start: toISO(new Date(now.getFullYear(), now.getMonth(), 1)),
    end: toISO(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
}

const PRESET_LABELS: Record<Exclude<PeriodPreset, 'custom'>, string> = {
  'current-month': 'Este mês',
  'last-month': 'Mês passado',
  'last-3-months': 'Últimos 3 meses',
  year: 'Ano atual',
};

export function FinancePeriodProvider({ children }: { children: ReactNode }) {
  const [preset, setPresetState] = useState<PeriodPreset>('current-month');
  const [custom, setCustom] = useState<PeriodRange | null>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem('mf-period');
    if (stored === 'current-month' || stored === 'last-month' || stored === 'last-3-months' || stored === 'year') {
      setPresetState(stored);
    }
  }, []);

  const setPreset = (p: PeriodPreset) => {
    setPresetState(p);
    window.localStorage.setItem('mf-period', p === 'custom' ? 'current-month' : p);
  };

  const range = useMemo(() => computeRange(preset, custom), [preset, custom]);
  const label = preset === 'custom' && custom
    ? `${custom.start.split('-').reverse().join('/')} – ${custom.end.split('-').reverse().join('/')}`
    : PRESET_LABELS[preset as Exclude<PeriodPreset, 'custom'>];

  return (
    <PeriodContext.Provider value={{ preset, setPreset, range, label }}>
      {children}
    </PeriodContext.Provider>
  );
}

export function useFinancePeriod(): PeriodContextValue {
  const ctx = useContext(PeriodContext);
  if (!ctx) throw new Error('useFinancePeriod must be used within FinancePeriodProvider');
  return ctx;
}

export function monthBounds(iso: string): PeriodRange {
  const [y, m] = iso.split('-').map(Number);
  return {
    start: `${y}-${String(m).padStart(2, '0')}-01`,
    end: toISO(new Date(y, m, 0)),
  };
}
