'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import type { Organization } from '@/lib/types';
import type { PermissionName } from '@/lib/permissions';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  organization: Organization | null;
  role: string | null;
  permissions: PermissionName[];
  loading: boolean;
  authError: string | null;
  signOut: () => Promise<void>;
  refreshOrganization: () => Promise<void>;
  hasPermission: (permission: PermissionName) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const loadSession = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!mounted) return;
        if (error) throw error;
        setSession(data.session);
        setUser(data.session?.user ?? null);
      } catch {
        if (mounted) {
          setAuthError('Não foi possível carregar sua sessão. Atualize a página e tente novamente.');
          setSession(null);
          setUser(null);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void loadSession();

    let subscription: { unsubscribe: () => void } | null = null;
    try {
      const result = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        setAuthError(null);
        setLoading(false);
      });
      subscription = result.data.subscription;
    } catch {
      if (mounted) {
        setAuthError('Não foi possível conectar ao serviço de acesso.');
        setLoading(false);
      }
    }

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } finally {
      setSession(null);
      setUser(null);
      router.replace('/login');
      router.refresh();
    }
  }, [router]);

  const refreshOrganization = useCallback(async () => undefined, []);
  const hasPermission = useCallback((_permission: PermissionName) => true, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        organization: null,
        role: null,
        permissions: [],
        loading,
        authError,
        signOut,
        refreshOrganization,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
