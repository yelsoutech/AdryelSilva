'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import type { FinanceContext as FinanceContextRow, ContextScope } from '@/lib/finance';

interface GlobalContextValue {
  scope: ContextScope;
  setScope: (scope: ContextScope) => void;
  contexts: FinanceContextRow[];
  /** Context ids covered by the active scope (both for consolidated). */
  contextIds: string[];
  contextId: string | null;
  personalId: string | null;
  professionalId: string | null;
  loading: boolean;
  refreshContexts: () => Promise<void>;
}

const GlobalContext = createContext<GlobalContextValue | null>(null);

export function FinanceScopeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [scope, setScopeState] = useState<ContextScope>('consolidated');
  const [contexts, setContexts] = useState<FinanceContextRow[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshContexts = useCallback(async () => {
    if (!user) {
      setContexts([]);
      setLoading(false);
      return;
    }
    const { data, error } = await supabase
      .from('finance_contexts')
      .select('id, kind, name, is_active')
      .order('kind');
    if (error) {
      setContexts([]);
    } else {
      setContexts((data ?? []) as FinanceContextRow[]);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    refreshContexts();
  }, [refreshContexts]);

  const personal = contexts.find((c) => c.kind === 'personal') ?? null;
  const professional = contexts.find((c) => c.kind === 'professional') ?? null;

  const contextIds =
    scope === 'consolidated'
      ? contexts.map((c) => c.id)
      : scope === 'personal'
        ? personal
          ? [personal.id]
          : []
        : professional
          ? [professional.id]
          : [];

  const setScope = (next: ContextScope) => {
    setScopeState(next);
    window.localStorage.setItem('mf-scope', next);
  };

  useEffect(() => {
    const stored = window.localStorage.getItem('mf-scope');
    if (stored === 'personal' || stored === 'professional' || stored === 'consolidated') {
      setScopeState(stored);
    }
  }, []);

  return (
    <GlobalContext.Provider
      value={{
        scope,
        setScope,
        contexts,
        contextIds,
        contextId: contextIds.length === 1 ? contextIds[0] : null,
        personalId: personal?.id ?? null,
        professionalId: professional?.id ?? null,
        loading,
        refreshContexts,
      }}
    >
      {children}
    </GlobalContext.Provider>
  );
}

export function useFinanceScope(): GlobalContextValue {
  const ctx = useContext(GlobalContext);
  if (!ctx) throw new Error('useFinanceScope must be used within FinanceScopeProvider');
  return ctx;
}

/**
 * Runs a Supabase query once per context id covered by the scope and merges rows.
 * For a single context it issues one query; for consolidated, two parallel ones.
 */
export async function fetchForScope<T>(
  contextIds: string[],
  build: (contextId: string) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<{ rows: T[]; error: string | null }> {
  if (contextIds.length === 0) return { rows: [], error: null };
  if (contextIds.length === 1) {
    const { data, error } = await build(contextIds[0]);
    return { rows: (data ?? []) as T[], error: error?.message ?? null };
  }
  const results = await Promise.all(contextIds.map((id) => build(id)));
  const rows = results.flatMap((r) => (r.data ?? []) as T[]);
  const error = results.find((r) => r.error)?.error?.message ?? null;
  return { rows, error };
}
