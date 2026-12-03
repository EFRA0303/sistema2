'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCompany } from '@/lib/company';
import { useTheme } from '@/lib/theme';
import { Icon } from '@/components/Icon';
import { AccountMenu } from '@/components/AccountMenu';
import { OnlineBadge, PresenceHeartbeat } from '@/components/Presence';

const NAV: { group: string; items: { href: string; label: string; module: string; icon: string }[] }[] = [
  { group: 'Principal', items: [
    { href: '/dashboard', label: 'Dashboard', module: 'dashboard', icon: 'dashboard' },
    { href: '/patients', label: 'Pacientes', module: 'patients', icon: 'patients' },
    { href: '/appointments', label: 'Citas', module: 'appointments', icon: 'appointments' },
    { href: '/alerts', label: 'Alertas', module: 'dashboard', icon: 'alerts' },
  ] },
  { group: 'Gestión de apoyo', items: [
    { href: '/catalog', label: 'Tratamientos y paquetes', module: 'catalog', icon: 'catalog' },
    { href: '/physiotherapists', label: 'Fisioterapeutas', module: 'physiotherapists', icon: 'physios' },
    { href: '/inventory', label: 'Productos e inventario', module: 'inventory', icon: 'inventory' },
    { href: '/sales', label: 'Recibos de pago', module: 'sales', icon: 'sales' },
  ] },
  { group: 'Administración', items: [
    { href: '/accounting', label: 'Contabilidad', module: 'accounting', icon: 'money' },
    { href: '/reports', label: 'Reportes', module: 'reports', icon: 'reports' },
    { href: '/users', label: 'Usuarios y roles', module: 'users', icon: 'users' },
    { href: '/audit', label: 'Auditoría', module: 'audit', icon: 'audit' },
    { href: '/whatsapp', label: 'Mensajes de WhatsApp', module: 'company', icon: 'chat' },
    { href: '/company', label: 'Empresa', module: 'company', icon: 'company' },
  ] },
];

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout, can } = useAuth();
  const { identity, asset } = useCompany();
  const { theme, toggle } = useTheme();
  const path = usePathname();
  // Globo rojo en «Alertas»: cuántas urgentes hay (se revisa cada 2 minutos)
  const [urgent, setUrgent] = useState(0); const seeAlerts = !!user && can('dashboard', 'view');
  useEffect(() => {
    if (!seeAlerts) return;
    const load = () => api('/alerts').then((a: any[]) => setUrgent(a.filter((x) => x.severity === 'high').length)).catch(() => {});
    load(); const t = setInterval(load, 120000); return () => clearInterval(t);
  }, [seeAlerts, path]);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!loading && !user) router.replace('/login'); }, [loading, user, router]);
  useEffect(() => { setOpen(false); }, [path]);
  const isPatient = user?.role === 'Paciente';
  useEffect(() => { if (isPatient && !path.startsWith('/portal')) router.replace('/portal'); }, [isPatient, path, router]);
  if (isPatient && !loading && user) {
    const logoP = asset('logo');
    return (
      <div className="portal-shell">
        <header className="topbar portal-top no-print">
          <Link href="/portal" className="row" style={{ gap: 10 }}>
            <span className="sb-logo">{/* eslint-disable-next-line @next/next/no-img-element */}{logoP ? <img src={logoP} alt="" /> : <span>{identity.name.slice(0, 2).toUpperCase()}</span>}</span>
            <span className="tb-title"><span>Portal del paciente</span><strong>{identity.name}</strong></span>
          </Link>
          <div className="row" style={{ gap: 10 }}>
            <button className="icon-btn" onClick={toggle} aria-label="Cambiar tema"><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
            <AccountMenu />
          </div>
        </header>
        <PresenceHeartbeat />
        <main className="portal-main">{path.startsWith('/portal') ? children : null}</main>
      </div>
    );
  }
  if (loading || !user) return <div className="empty" style={{ paddingTop: 120 }}>Cargando…</div>;

  const current = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group }))).find((i) => path.startsWith(i.href));
  const logo = asset('logo');

  return (
    <div className="shell">
      <aside className={'sidebar no-print' + (open ? ' sidebar--open' : '')}>
        <div className="sb-brand">
          <div className="sb-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logo ? <img src={logo} alt="" /> : <span>{identity.name.slice(0, 2).toUpperCase()}</span>}
          </div>
          <div className="sb-name"><strong>{identity.name}</strong><small>{identity.subtitle}</small></div>
          <button className="sb-close" onClick={() => setOpen(false)} aria-label="Cerrar menú"><Icon name="close" /></button>
        </div>
        <nav className="nav">
          {NAV.map((g) => {
            const items = g.items.filter((i) => can(i.module));
            if (!items.length) return null;
            return (
              <div key={g.group}>
                <div className="nav-group">{g.group}</div>
                {items.map((i) => (
                  <Link key={i.href} href={i.href} className={path.startsWith(i.href) ? 'on' : ''}><Icon name={i.icon} /><span>{i.label}</span>{i.href === '/alerts' && urgent > 0 && <em className="nav-badge" title={`${urgent} alerta(s) urgente(s)`}>{urgent > 99 ? '99+' : urgent}</em>}</Link>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="side-user">
          <span className="avatar">{initials(user.fullName)}</span>
          <span className="who"><strong>{user.fullName}</strong><small>{user.role}</small></span>
        </div>
      </aside>
      <button className={'sb-overlay' + (open ? ' sb-overlay--on' : '')} aria-label="Cerrar menú" onClick={() => setOpen(false)} />

      <div className="workspace">
        <header className="topbar no-print">
          <div className="row" style={{ gap: 12 }}>
            <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Abrir menú"><Icon name="menu" /></button>
            <div className="tb-title"><span>{current?.group ?? identity.name}</span><strong>{current?.label ?? identity.name}</strong></div>
          </div>
          <div className="row" style={{ gap: 10 }}>
            <OnlineBadge />
            <button className="icon-btn" onClick={toggle} aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
            <AccountMenu />
          </div>
        </header>
        <PresenceHeartbeat />
        <main className="main" key={identity.currency}>{children}</main>
      </div>
    </div>
  );
}
