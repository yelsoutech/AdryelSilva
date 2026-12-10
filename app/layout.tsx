import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { AuthProvider } from '@/lib/auth-context';
import { ThemeProvider } from '@/lib/theme-context';
import { FinanceScopeProvider } from '@/lib/finance-scope';
import { FinancePeriodProvider } from '@/lib/finance-period';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Meu Financeiro',
  description: 'Gestão financeira inteligente para as suas contas pessoais e profissionais',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className={inter.className}>
        <AuthProvider>
          <FinanceScopeProvider>
            <FinancePeriodProvider>
              <ThemeProvider>{children}</ThemeProvider>
            </FinancePeriodProvider>
          </FinanceScopeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
