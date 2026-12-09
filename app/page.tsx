'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AlertCircle, Loader2, Wallet2 } from 'lucide-react';

export default function Home() {
  const router = useRouter();
  const { user, loading, authError } = useAuth();

  useEffect(() => {
    if (loading) return;
    router.replace(user ? '/dashboard' : '/login');
  }, [loading, router, user]);

  if (authError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-md rounded-2xl border border-destructive/30 bg-card p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
          <h1 className="mt-4 text-lg font-semibold">Não foi possível abrir o Meu Financeiro</h1>
          <p className="mt-2 text-sm text-muted-foreground">{authError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary shadow-lg shadow-primary/20">
          <Wallet2 className="h-7 w-7 text-primary-foreground" />
        </div>
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    </div>
  );
}
