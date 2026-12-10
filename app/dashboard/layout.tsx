'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  CreditCard,
  CalendarClock,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  Target,
  Gem,
  BarChart3,
  Sparkles,
  Settings,
  Menu,
  X,
  LogOut,
  ChevronDown,
  Sun,
  Moon,
  Wallet2,
  Plus,
  Bell,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { useFinanceScope } from '@/lib/finance-scope';
import { useFinancePeriod, type PeriodPreset } from '@/lib/finance-period';
import type { ContextScope } from '@/lib/finance';

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
}

const navItems: NavItem[] = [
  { label: 'Visão geral', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Lançamentos financeiros', href: '/dashboard/transactions', icon: ArrowLeftRight },
  { label: 'Contas e carteiras', href: '/dashboard/accounts', icon: Wallet },
  { label: 'Cartões de crédito', href: '/dashboard/cards', icon: CreditCard },
  { label: 'Contas a pagar', href: '/dashboard/commitments', icon: CalendarClock },
  { label: 'Receitas recorrentes', href: '/dashboard/recurring?kind=income', icon: TrendingUp },
  { label: 'Despesas recorrentes', href: '/dashboard/recurring?kind=expense', icon: TrendingDown },
  { label: 'Orçamentos', href: '/dashboard/budgets', icon: PiggyBank },
  { label: 'Metas financeiras', href: '/dashboard/goals', icon: Target },
  { label: 'Patrimônio', href: '/dashboard/assets', icon: Gem },
  { label: 'Relatórios', href: '/dashboard/reports', icon: BarChart3 },
  { label: 'Inteligência financeira', href: '/dashboard/intelligence', icon: Sparkles },
  { label: 'Configurações', href: '/dashboard/settings', icon: Settings },
];

const scopeOptions: { value: ContextScope; label: string }[] = [
  { value: 'personal', label: 'Pessoal' },
  { value: 'professional', label: 'Profissional' },
  { value: 'consolidated', label: 'Consolidado' },
];

const periodOptions: { value: PeriodPreset; label: string }[] = [
  { value: 'current-month', label: 'Este mês' },
  { value: 'last-month', label: 'Mês passado' },
  { value: 'last-3-months', label: 'Últimos 3 meses' },
  { value: 'year', label: 'Ano atual' },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { scope, setScope, contexts } = useFinanceScope();
  const { preset, setPreset, label: periodLabel } = useFinancePeriod();

  useEffect(() => {
    if (!loading && !user) {
      const redirect = encodeURIComponent(pathname);
      router.replace(`/login?redirect=${redirect}`);
    }
  }, [loading, user, pathname, router]);

  const initials = (user?.email || '?').charAt(0).toUpperCase();
  const hasContexts = contexts.length > 0;

  const activeItem = navItems.find((item) => {
    const base = item.href.split('?')[0];
    return pathname === base || pathname.startsWith(base + '/');
  });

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

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
          {navItems.map((item) => {
            const base = item.href.split('?')[0];
            const isActive = pathname === base || pathname.startsWith(base + '/');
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
                  className={cn('h-4 w-4 shrink-0', isActive && 'text-[hsl(213_60%_62%)]')}
                />
                <span className="truncate">{item.label}</span>
                {isActive && (
                  <span className="ml-auto h-4 w-1 shrink-0 rounded-full bg-[hsl(213_60%_62%)]" />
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
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b bg-background/80 px-4 backdrop-blur lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              className="text-foreground lg:hidden"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <p className="hidden max-w-[220px] truncate text-sm font-medium text-muted-foreground xl:block">
              {activeItem?.label ?? 'Visão geral'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {hasContexts && (
              <div className="hidden rounded-lg bg-secondary p-1 sm:flex">
                {scopeOptions.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setScope(opt.value)}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-xs font-medium transition-all',
                      scope === opt.value
                        ? 'bg-primary text-primary-foreground shadow'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <div className="relative">
              <button
                onClick={() => {
                  setPeriodOpen(!periodOpen);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <CalendarRangeIcon className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{periodLabel}</span>
                <ChevronDown className="h-3 w-3" />
              </button>
              {periodOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setPeriodOpen(false)} />
                  <div className="absolute right-0 top-full z-50 mt-2 w-44 overflow-hidden rounded-xl border bg-popover shadow-lg">
                    {periodOptions.map((opt) => (
                      <button
                        key={opt.value}
                        className={cn(
                          'flex w-full items-center px-3 py-2 text-sm transition-colors hover:bg-secondary',
                          preset === opt.value && 'font-semibold text-primary'
                        )}
                        onClick={() => {
                          setPreset(opt.value);
                          setPeriodOpen(false);
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  setPeriodOpen(false);
                }}
                aria-label="Notificações"
                className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <Bell className="h-4.5 w-4.5" />
                <NotificationDot />
              </button>
              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                  <NotificationList
                    overdueRoute="/dashboard/commitments"
                    budgetsRoute="/dashboard/budgets"
                    onClose={() => setNotifOpen(false)}
                  />
                </>
              )}
            </div>

            <button
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              {theme === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
            </button>

            <button
              onClick={() => router.push('/dashboard/transactions?new=1')}
              className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden md:inline">Novo lançamento</span>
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

        {hasContexts && (
          <div className="flex gap-1 border-b bg-secondary/40 px-4 py-2 sm:hidden">
            {scopeOptions.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setScope(opt.value)}
                className={cn(
                  'flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-all',
                  scope === opt.value
                    ? 'bg-primary text-primary-foreground shadow'
                    : 'text-muted-foreground'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        <main className="animate-fade-up p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

function CalendarRangeIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18M8 14h3" />
    </svg>
  );
}

function NotificationDot() {
  const [hasAlerts, setHasAlerts] = useState(false);
  useEffect(() => {
    void checkAlerts().then(setHasAlerts);
  }, []);
  if (!hasAlerts) return null;
  return <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-pending" />;
}

async function checkAlerts(): Promise<boolean> {
  try {
    const { supabase } = await import('@/lib/supabase/client');
    const today = new Date();
    const iso = new Date(today.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
    const { count } = await supabase
      .from('finance_commitments')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
      .lt('due_on', iso);
    return (count ?? 0) > 0;
  } catch {
    return false;
  }
}

function NotificationList({
  overdueRoute,
  budgetsRoute,
  onClose,
}: {
  overdueRoute: string;
  budgetsRoute: string;
  onClose: () => void;
}) {
  const [items, setItems] = useState<string[]>([]);
  useEffect(() => {
    void (async () => {
      try {
        const { supabase } = await import('@/lib/supabase/client');
        const today = new Date();
        const iso = new Date(today.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
        const { data } = await supabase
          .from('finance_commitments')
          .select('description, due_on')
          .eq('status', 'pending')
          .lt('due_on', iso)
          .order('due_on')
          .limit(5);
        setItems((data ?? []).map((d: { description: string }) => `Vencida: ${d.description}`));
      } catch {
        setItems([]);
      }
    })();
  }, []);

  return (
    <div className="absolute right-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-xl border bg-popover shadow-lg">
      <div className="border-b px-4 py-2.5 text-sm font-semibold">Notificações</div>
      <div className="max-h-64 overflow-y-auto p-2">
        {items.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-muted-foreground">
            Nenhum compromisso vencido. Tudo em ordem!
          </p>
        ) : (
          items.map((text, i) => (
            <button
              key={i}
              className="flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-secondary"
              onClick={() => {
                onClose();
                window.location.href = overdueRoute;
              }}
            >
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-expense" />
              {text}
            </button>
          ))
        )}
      </div>
      <button
        className="w-full border-t px-4 py-2 text-xs text-primary transition-colors hover:bg-secondary"
        onClick={() => {
          onClose();
          window.location.href = budgetsRoute;
        }}
      >
        Ver orçamentos
      </button>
    </div>
  );
}
