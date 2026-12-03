'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useCompany } from '@/lib/company';
import { money } from '@/lib/format';
import { Select } from '@/components/Select';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { apptWhen } from '@/lib/whatsapp';

type Sev = 'high' | 'medium' | 'low';
const AREAS: [string, string, string][] = [
  ['agenda', 'Agenda', 'citas sin cerrar e inasistencias'],
  ['patients', 'Pacientes', 'seguimiento, paquetes, consentimientos y valoraciones'],
  ['billing', 'Cobros', 'saldos con más de 7 días'],
  ['inventory', 'Inventario', 'vencidos, por vencer y stock bajo'],
];
const TYPES: Record<string, string> = {
  appointment_unclosed: 'Citas por cerrar', portal_booking: 'Reservas nuevas del portal', no_show: 'Inasistencias', patient_absent: 'Pacientes sin asistir', no_next_appointment: 'Sin próxima cita',
  package_expiring: 'Paquetes por vencer o vencidos', sessions_exhausted: 'Sesiones agotadas', consent_pending: 'Consentimientos pendientes', assessment_due: 'Valoraciones por actualizar',
  balance_due: 'Saldos por cobrar', low_stock: 'Stock bajo o sin stock', running_low: 'Productos por agotarse (aviso de sesión)', product_expired: 'Productos vencidos', product_expiring: 'Productos por vencer',
};
const SEV: Record<Sev, { one: string; many: string; pill: string }> = { high: { one: 'urgente', many: 'urgentes', pill: 'bad' }, medium: { one: 'atención', many: 'atención', pill: 'warn' }, low: { one: 'informativa', many: 'informativas', pill: 'info' } };
const norm = (x: string) => (x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const PREVIEW = 3;

export default function AlertsPage() {
  const { identity } = useCompany() as any;
  const [alerts, setAlerts] = useState<any[]>(); const [err, setErr] = useState(''); const [at, setAt] = useState<Date>();
  const [area, setArea] = useState(''); const [sev, setSev] = useState(''); const [type, setType] = useState(''); const [q, setQ] = useState(''); const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const load = () => api('/alerts').then((a) => { setAlerts(a); setAt(new Date()); setErr(''); }).catch((e) => setErr(e.message));
    load(); const t = setInterval(load, 120000); return () => clearInterval(t);
  }, []);
  const [busyAck, setBusyAck] = useState('');
  async function seen(a: any) {
    setBusyAck(a.ack.id);
    try { await api(`/alerts/seen/${a.ack.id}`, { method: 'POST' }); setAlerts((l) => (l ?? []).filter((x) => x.ack?.id !== a.ack.id)); setErr(''); } catch (e: any) { setErr(e.message); } finally { setBusyAck(''); }
  }
  const all = alerts ?? [];
  const bySev = (s: Sev) => all.filter((a) => a.severity === s).length;
  const types = useMemo(() => [...new Set(all.filter((a) => !area || a.area === area).map((a) => a.type))], [all, area]);
  const shown = all.filter((a) => (!area || a.area === area) && (!sev || a.severity === sev) && (!type || a.type === type)).filter((a) => { const k = norm(q.trim()); return !k || norm(`${a.name ?? ''} ${a.title} ${a.info ?? a.detail}`).includes(k); });
  const filtering = !!(sev || type || q.trim());
  if (!alerts) return err ? <div className="err">{err}</div> : <div className="empty">Cargando…</div>;

  const msg = (a: any) => a.type === 'portal_booking' ? `Hola ${a.firstName}, le saludamos de ${identity?.name ?? 'nuestro spa'}. Recibimos su reserva de ${a.service || 'su cita'} para el ${apptWhen(a.apptStartsAt).fecha} a las ${apptWhen(a.apptStartsAt).hora}. ¿Nos confirma su asistencia? ¡Gracias!`
    : a.type === 'balance_due' ? `Hola ${a.firstName}, le saludamos de ${identity?.name ?? 'nuestro spa'}. Le recordamos que tiene un saldo pendiente de ${money(a.amount)}. Cuando guste puede regularizarlo en recepción o por QR. ¡Muchas gracias!`
    : a.type === 'no_show' || a.type === 'patient_absent' || a.type === 'no_next_appointment' || a.type === 'package_expiring' ? `Hola ${a.firstName}, le saludamos de ${identity?.name ?? 'nuestro spa'}. Queremos ayudarle a agendar su próxima sesión. ¿Qué día y hora le queda mejor?`
    : undefined;

  return (
    <div className="stack">
      <div className="page-head"><div><h1>Alertas del sistema</h1><p>{all.length} alerta{all.length === 1 ? '' : 's'} activa{all.length === 1 ? '' : 's'}{at ? ` · actualizado a las ${at.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}` : ''}</p></div></div>
      {err && <div className="err">{err}</div>}

      <div className="al-sev">
        {([['high', '!', 'Urgentes · atender hoy'], ['medium', '▲', 'Requieren atención esta semana'], ['low', 'i', 'Informativas']] as [Sev, string, string][]).map(([s, ic, label]) => (
          <button key={s} className={`al-sevc ${s}` + (sev === s ? ' on' : '')} aria-pressed={sev === s} onClick={() => { const on = sev !== s; setSev(on ? s : ''); setArea(''); setType(''); setQ(''); if (on) setTimeout(() => document.getElementById('al-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }}><i>{ic}</i><span><b>{bySev(s)}</b>{label}</span></button>))}
      </div>

      <div className="al-areas">
        <button className={!area && !sev ? 'on' : ''} onClick={() => { setArea(''); setType(''); setSev(''); }}>Todas <em>{all.length}</em></button>
        {AREAS.map(([k, l]) => { const n = all.filter((a) => a.area === k).length; return n ? <button key={k} className={area === k ? 'on' : ''} onClick={() => { setArea(k); setType(''); }}>{l} <em>{n}</em></button> : null; })}
      </div>
      <div className="acc-bar">
        <input className="input grow" placeholder="Buscar paciente o producto…" aria-label="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="input" aria-label="Urgencia" value={sev} onChange={(e) => setSev(e.target.value)}><option value="">Urgencia: todas</option><option value="high">Urgentes</option><option value="medium">Requieren atención</option><option value="low">Informativas</option></Select>
        <Select className="input" aria-label="Tipo" value={type} onChange={(e) => setType(e.target.value)}><option value="">Tipo: todos</option>{types.map((t) => <option key={t} value={t}>{TYPES[t] ?? t}</option>)}</Select>
      </div>

      <div id="al-list" style={{ scrollMarginTop: 80 }} />
      {sev && <div className="row between wrap al-showing"><span>Mostrando las <b>{shown.length}</b> alerta{shown.length === 1 ? '' : 's'} {SEV[sev as Sev][shown.length === 1 ? 'one' : 'many']}{area || type || q.trim() ? ' (con los filtros aplicados)' : ''}</span><button className="btn sm" onClick={() => { setSev(''); setArea(''); setType(''); setQ(''); }}>Ver todas</button></div>}
      {!shown.length && <div className="card okmsg">{all.length ? 'Ninguna alerta coincide con el filtro.' : '✔ No hay alertas. Todo al día.'}</div>}
      {AREAS.filter(([k]) => !area || area === k).map(([k, label, sub]) => {
        const rows = shown.filter((a) => a.area === k); if (!rows.length) return null;
        const expanded = filtering || !!area || !!open[k] || rows.length <= PREVIEW; const list = expanded ? rows : rows.slice(0, PREVIEW);
        return (
          <section key={k} className="al-grp">
            <header><div><b>{label}</b> <span>· {sub}</span></div>
              <div className="row" style={{ gap: 6 }}>{(['high', 'medium', 'low'] as Sev[]).map((s) => { const n = rows.filter((a) => a.severity === s).length; return n ? <span key={s} className={'pill ' + SEV[s].pill}>{n} {n === 1 ? SEV[s].one : SEV[s].many}</span> : null; })}</div></header>
            {list.map((a, i) => (
              <div key={`${a.type}-${a.patientId ?? a.name}-${i}`} className="al-row">
                <span className={'dot ' + a.severity} aria-hidden="true" />
                <div className="al-txt">
                  <small>{a.title}{a.when ? ` · ${a.when}` : ''}</small>
                  {a.patientId ? <Link href={`/patients/${a.patientId}`}>{a.name}</Link> : <b>{a.name ?? a.title}</b>}
                  <span>{a.type === 'balance_due' && a.amount != null ? `Debe ${money(a.amount)} ` : ''}{a.info ?? a.detail}</span>
                </div>
                <div className="al-act">
                  {a.patientId && msg(a) && <WhatsAppButton phone={a.phone} firstName={a.firstName} lastName={a.lastName} message={msg(a)} />}
                  {a.ack ? <button className="btn primary" disabled={busyAck === a.ack.id} onClick={() => seen(a)} title="Ya lo vi: deja de aparecer en alertas">{a.ack.label}</button> : a.action ? <Link href={a.action.href} className="btn primary">{a.action.label}</Link> : a.link && <Link href={a.link} className="btn">Abrir</Link>}
                </div>
              </div>))}
            {!expanded && <button className="al-more" onClick={() => setOpen((o) => ({ ...o, [k]: true }))}>Ver las {rows.length} alertas de {label} ▾</button>}
            {expanded && !!open[k] && rows.length > PREVIEW && !filtering && !area && <button className="al-more" onClick={() => setOpen((o) => ({ ...o, [k]: false }))}>Mostrar menos ▴</button>}
          </section>
        );
      })}
    </div>
  );
}
