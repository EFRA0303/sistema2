'use client';
import { promoBadge } from '@/lib/promo';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { fmtDateTime, money } from '@/lib/format';
import { Err, Pill, Progress } from '@/components/ui';

const ST: Record<string, string> = { scheduled: 'Reservada', confirmed: 'Confirmada', attended: 'Atendida', no_show: 'No asistió', cancelled: 'Cancelada' };

export default function PortalHome() {
  const [me, setMe] = useState<any>(); const [cat, setCat] = useState<any>(); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const load = useCallback(() => { api('/portal/me').then(setMe).catch((e) => setErr(e.message)); api('/portal/catalog').then(setCat).catch(() => {}); }, []);
  useEffect(() => { load(); }, [load]);
  if (err) return <Err msg={err} />;
  if (!me) return <div className="empty">Cargando…</div>;
  const now = Date.now();
  const upcoming = me.appointments.filter((a: any) => ['scheduled', 'confirmed'].includes(a.status) && new Date(a.startsAt).getTime() > now).sort((a: any, b: any) => +new Date(a.startsAt) - +new Date(b.startsAt));
  const past = me.appointments.filter((a: any) => !upcoming.includes(a)).slice(0, 8);
  const cancel = async (id: string) => {
    if (!confirm('¿Cancelar esta cita?')) return;
    setBusy(id); setErr('');
    try { await api(`/portal/appointments/${id}/cancel`, { method: 'POST' }); load(); } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  };
  return (
    <>
      <div className="card pt-hero">
        <div><div className="small muted">{me.patient.code}</div><h1>Hola, {me.patient.firstName}</h1><div className="muted">Reserve su próxima cita y revise sus tratamientos.</div></div>
        <Link href="/portal/reservar" className="btn primary">Reservar una cita</Link>
      </div>
      <Err msg={err} />
      {me.balance > 0 && <div className="pill warn" style={{ alignSelf: 'flex-start' }}>Saldo pendiente: {money(me.balance)} · consúltelo en recepción</div>}

      <div className="card stack">
        <h2>Mis próximas citas</h2>
        {upcoming.length === 0 ? <div className="muted">No tiene citas pendientes.</div> : (
          <div className="pt-grid">{upcoming.map((a: any) => (
            <div key={a.id} className="pt-item">
              <strong>{a.treatment?.name ?? 'Cita'}</strong>
              <span>{fmtDateTime(a.startsAt)}</span>
              <span className="small muted">{a.physiotherapist?.fullName}</span>
              {a.notes && <span className="small muted">{a.notes}</span>}
              <div className="row between"><Pill value={a.status} label={ST[a.status]} /><button className="btn sm" disabled={busy === a.id} onClick={() => cancel(a.id)}>Cancelar</button></div>
            </div>
          ))}</div>
        )}
      </div>

      <div className="card stack">
        <h2>Mis tratamientos</h2>
        {me.treatments.length === 0 ? <div className="muted">Aún no tiene tratamientos registrados.</div> : (
          <div className="pt-grid">{me.treatments.map((t: any) => (
            <div key={t.id} className="pt-item">
              <strong>{t.name}</strong>{t.packageName && <span className="small muted">Paquete: {t.packageName}</span>}
              <Progress value={t.usedSessions} max={t.totalSessions} />
              <span className="small">{t.usedSessions} de {t.totalSessions} sesiones · quedan {Math.max(0, t.totalSessions - t.usedSessions)}</span>
            </div>
          ))}</div>
        )}
      </div>

      {cat?.promotions?.length > 0 && (
        <div className="card stack">
          <h2>Promociones</h2>
          <div className="pt-grid">{cat.promotions.map((p: any) => (
            <div key={p.id} className="pt-item">
              <strong>{p.name}</strong><span className="pill ok" style={{ alignSelf: 'flex-start' }}>{promoBadge(p)}</span>
              {p.description && <span className="small muted">{p.description}</span>}
              {p.upcoming ? <span className="pill mute" style={{ alignSelf: 'flex-start' }}>Muy pronto</span> : <Link className="btn sm" href={`/portal/reservar?promo=${p.id}`}>Aprovechar</Link>}
            </div>
          ))}</div>
        </div>
      )}

      {past.length > 0 && (
        <div className="card stack"><h2>Historial reciente</h2>
          {past.map((a: any) => <div key={a.id} className="row between small"><span>{fmtDateTime(a.startsAt)} · {a.treatment?.name}</span><Pill value={a.status} label={ST[a.status]} /></div>)}
        </div>
      )}
    </>
  );
}
