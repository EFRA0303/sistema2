'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const MODULE_NAMES: Record<string, string> = {
  dashboard: 'Dashboard', patients: 'Pacientes', appointments: 'Citas', alerts: 'Alertas', catalog: 'Tratamientos y paquetes', physiotherapists: 'Fisioterapeutas',
  inventory: 'Inventario', sales: 'Recibos de pago', reports: 'Reportes', users: 'Usuarios y roles', audit: 'Auditoría', 'business-hours': 'Horarios de atención', company: 'Empresa', whatsapp: 'Mensajes de WhatsApp', portal: 'Portal del paciente',
};
const IDLE_MS = 5 * 60_000;

/** Envía el latido de presencia (cada 25 s). Pasa a «segundo plano» si la pestaña está oculta o hay 5 min sin actividad. */
export const MODULE_LABELS = MODULE_NAMES;

export function PresenceHeartbeat() {
  const path = usePathname(); const { user } = useAuth();
  const last = useRef(Date.now()); const pathRef = useRef(path); pathRef.current = path;
  useEffect(() => {
    if (!user) return;
    const act = () => { last.current = Date.now(); };
    const ev = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    ev.forEach((e) => window.addEventListener(e, act, { passive: true }));
    const beat = () => {
      const away = document.hidden || Date.now() - last.current > IDLE_MS;
      api('/presence/ping', { method: 'POST', body: { page: pathRef.current, away } }).catch(() => {});
    };
    beat();
    const t = setInterval(beat, 25_000);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', beat); ev.forEach((e) => window.removeEventListener(e, act)); };
  }, [user]);
  useEffect(() => { last.current = Date.now(); }, [path]);
  return null;
}

export type PresenceData = { online: number; away: number; total: number; users: { id: string; fullName: string; email: string; role: string; state: 'online' | 'away' | 'offline'; page: string | null; since: string | null; lastSeenAt: string | null }[] };

export function usePresence(every: number) {
  const [data, setData] = useState<PresenceData | null>(null);
  useEffect(() => {
    let off = false;
    const load = () => { if (document.hidden) return; api('/presence').then((r) => { if (!off) setData(r); }).catch(() => {}); };
    load(); const t = setInterval(load, every);
    document.addEventListener('visibilitychange', load);
    return () => { off = true; clearInterval(t); document.removeEventListener('visibilitychange', load); };
  }, [every]);
  return data;
}

/** Contador en la barra superior (solo el Administrador). */
export function OnlineBadge() {
  const { can, user } = useAuth();
  if (user?.role !== 'Administrador' || !can('users', 'view')) return null;
  return <OnlineBadgeInner />;
}
function OnlineBadgeInner() {
  const d = usePresence(15_000);
  return (
    <Link href="/users" className="online-badge" title="Ver usuarios en línea">
      <span className="dot dot--online" /> <b>{d?.online ?? '–'}</b> <span className="ob-txt">en línea</span>
    </Link>
  );
}

export function ago(iso: string | null) {
  if (!iso) return 'nunca';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'hace instantes';
  const m = Math.floor(s / 60); if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60); if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}
const initials = (n: string) => n.split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

export function OnlinePanel() {
  const d = usePresence(5_000);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 10_000); return () => clearInterval(t); }, []);
  if (!d) return <p className="muted">Cargando…</p>;
  const off = d.total - d.online - d.away;
  return (
    <div className="stack">
      <div className="op-tiles">
        <div className="op-tile"><span className="dot dot--online" /><b>{d.online}</b><small>En línea</small></div>
        <div className="op-tile"><span className="dot dot--away" /><b>{d.away}</b><small>En segundo plano</small></div>
        <div className="op-tile"><span className="dot dot--off" /><b>{off}</b><small>Desconectados</small></div>
      </div>
      <p className="muted" style={{ margin: 0 }}>Se actualiza automáticamente cada pocos segundos. «Segundo plano» = pestaña oculta o más de 5 min sin actividad.</p>
      <div className="op-grid">
        {d.users.map((u) => (
          <div key={u.id} className={'op-card op-card--' + u.state}>
            <span className="avatar avatar--soft">{initials(u.fullName)}<i className={'dot dot--' + (u.state === 'offline' ? 'off' : u.state)} /></span>
            <div className="op-info">
              <strong>{u.fullName}</strong>
              <small>{u.role}</small>
              {u.state === 'offline'
                ? <small>Última actividad: {ago(u.lastSeenAt)}</small>
                : <small>{u.state === 'away' ? 'En segundo plano' : 'En línea'} · {MODULE_NAMES[u.page ?? ''] ?? u.page} · conectado {ago(u.since)}</small>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
