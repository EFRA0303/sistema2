'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth';

const NAV: { group: string; items: { href: string; label: string; module: string }[] }[] = [
  { group: 'Principal', items: [
    { href: '/dashboard', label: 'Dashboard', module: 'dashboard' },
    { href: '/patients', label: 'Pacientes', module: 'patients' },
    { href: '/appointments', label: 'Citas', module: 'appointments' },
    { href: '/alerts', label: 'Alertas', module: 'dashboard' },
  ] },
  { group: 'Gestión de apoyo', items: [
    { href: '/catalog', label: 'Tratamientos y paquetes', module: 'catalog' },
    { href: '/physiotherapists', label: 'Fisioterapeutas', module: 'physiotherapists' },
    { href: '/inventory', label: 'Productos e inventario', module: 'inventory' },
    { href: '/sales', label: 'Notas de venta', module: 'sales' },
  ] },
  { group: 'Administración', items: [
    { href: '/reports', label: 'Reportes', module: 'reports' },
    { href: '/users', label: 'Usuarios y roles', module: 'users' },
    { href: '/audit', label: 'Auditoría', module: 'audit' },
  ] },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout, can } = useAuth();
  const path = usePathname();
  const router = useRouter();
  useEffect(() => { if (!loading && !user) router.replace('/login'); }, [loading, user, router]);
  if (loading || !user) return <div className="empty" style={{ paddingTop: 120 }}>Cargando…</div>;

  return (
    <div className="shell">
      <aside className="sidebar no-print">
        <div className="brand"><i /> SPA Pacientes</div>
        <nav className="nav">
          {NAV.map((g) => {
            const items = g.items.filter((i) => can(i.module));
            if (!items.length) return null;
            return (
              <div key={g.group}>
                <div className="nav-group">{g.group}</div>
                {items.map((i) => <Link key={i.href} href={i.href} className={path.startsWith(i.href) ? 'on' : ''}>{i.label}</Link>)}
              </div>
            );
          })}
        </nav>
        <div className="side-user">
          <div style={{ color: '#fff', fontWeight: 600 }}>{user.fullName}</div>
          <div>{user.role}</div>
          <button className="btn sm" style={{ marginTop: 8 }} onClick={logout}>Cerrar sesión</button>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
