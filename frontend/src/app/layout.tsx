import 'flag-icons/css/flag-icons.min.css';
import './globals.css';
import type { Metadata } from 'next';
import { AuthProvider } from '@/lib/auth';
import { CompanyProvider } from '@/lib/company';
import { THEME_INIT_SCRIPT, ThemeProvider } from '@/lib/theme';

export const metadata: Metadata = { title: 'SPA · Gestión de Pacientes', description: 'Sistema de gestión integral de pacientes para SPA' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} /></head>
      <body><ThemeProvider><CompanyProvider><AuthProvider>{children}</AuthProvider></CompanyProvider></ThemeProvider></body>
    </html>
  );
}
