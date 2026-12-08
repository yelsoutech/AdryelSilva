'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  CalendarClock,
  Repeat,
  Layers,
  PiggyBank,
  Target,
  Gem,
  BarChart3,
  Settings,
  Menu,
  X,
  LogOut,
  ChevronDown,
  Sun,
  Moon,
  Wallet2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { useFinanceScope } from '@/lib/finance-scope';
import type { ContextScope } from '@/lib/finance';

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
}

const navItems: NavItem[] = [
  { label: 'Painel', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Lançamentos', href: '/dashboard/transactions', icon: ArrowLeftRight },
  { label: 'Contas', href: '/dashboard/accounts', icon: Wallet },
  { label: 'Compromissos', href: '/dashboard/commitments', icon: CalendarClock },
  { label: 'Recorrentes', href: '/dashboard/recurring', icon: Repeat },
  { label: 'Parcelamentos', href: '/dashboard/installments', icon: Layers },
  { label: 'Orçamentos', href: '/dashboard/budgets', icon: PiggyBank },
  { label: 'Metas', href: '/dashboard/goals', icon: Target },
  { label: 'Patrimônio', href: '/dashboard/assets', icon: Gem },
  { label: 'Relatórios', href: '/dashboard/reports', icon: BarChart3 },
  { label: 'Configurações', href: '/dashboard/settings', icon: Settings },
];

const scopeOptions: { value: ContextScope; label: string }[] = [
  { value: 'personal', label: 'Pessoal' },
  { value: 'professional', label: 'Profissional' },
  { value: 'consolidated', label: 'Consolidado' },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { scope, setScope, contexts } = useFinanceScope();

  useEffect(() => {
    if (!loading && !user) {
      const redirect = encodeURIComponent(pathname);
      router.replace(`/login?redirect=${redirect}`);
    }
  }, [loading, user, pathname, router]);

  const initials = (user?.email || '?').charAt(0).toUpperCase();
  const hasContexts = contexts.length > 0;

  return (
    <div className="min-h-screen bg-background">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[hsl(var(--sidebar))] transition-transform duration-300 lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex h-16 items-center justify-between px-6">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[hsl(213_60%_45%)] to-[hsl(217_65%_28%)] shadow-lg shadow-black/20">
              <Wallet2 className="h-5 w-5 text-white" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-white">
              Meu Financeiro
            </span>
          </Link>
          <button
            className="text-white/70 hover:text-white lg:hidden"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {hasContexts && (
          <div className="px-4 pb-2">
            <p className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-white/40">
              Perspectiva
            </p>
            <div className="flex rounded-lg bg-white/5 p-1">
              {scopeOptions.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setScope(opt.value)}
                  className={cn(
                    'flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-all',
                    scope === opt.value
                      ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] shadow'
                      : 'text-white/60 hover:text-white'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
          {navItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-white/10 text-white'
                    : 'text-[hsl(var(--sidebar-foreground))] hover:bg-white/5 hover:text-white'
                )}
              >
                <item.icon
                  className={cn('h-4 w-4', isActive && 'text-[hsl(213_60%_62%)]')}
                />
                {item.label}
                {isActive && (
                  <span className="ml-auto h-4 w-1 rounded-full bg-[hsl(213_60%_62%)]" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 px-6 py-3">
          <p className="text-xs text-white/40">Meu Financeiro</p>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-background/80 px-4 backdrop-blur lg:px-8">
          <div className="flex items-center gap-3">
            <button
              className="text-foreground lg:hidden"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              {theme === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
            </button>

            <div className="relative">
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-secondary"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                  {initials}
                </div>
                <span className="hidden max-w-[180px] truncate text-sm font-medium sm:block">
                  {user?.email}
                </span>
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              </button>

              {userMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setUserMenuOpen(false)}
                  />
                  <div className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-xl border bg-popover shadow-lg">
                    <div className="border-b px-4 py-3">
                      <p className="truncate text-sm font-semibold">{user?.email}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">Proprietário</p>
                    </div>
                    <div className="p-2">
                      <button
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-secondary"
                        onClick={() => {
                          setUserMenuOpen(false);
                          router.push('/dashboard/settings');
                        }}
                      >
                        <Settings className="h-4 w-4" />
                        Configurações
                      </button>
                      <button
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-destructive transition-colors hover:bg-destructive/10"
                        onClick={() => signOut()}
                      >
                        <LogOut className="h-4 w-4" />
                        Sair
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="animate-fade-up p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
