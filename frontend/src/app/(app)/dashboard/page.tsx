'use client';
import { UnclosedBanner } from '@/components/Unclosed';
import { isLate, stLabel } from '@/lib/unclosed';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtTime, money, L } from '@/lib/format';
import { BarChart, Pill } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { useCompany } from '@/lib/company';

export default function Dashboard() {
  const { user } = useAuth();
  const { identity } = useCompany();
  const [d, setD] = useState<any>();
  const [err, setErr] = useState('');
  useEffect(() => { api('/dashboard').then(setD).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="err">{err}</div>;
  if (!d) return <div className="empty">Cargando…</div>;
  const k = d.kpi;
  const cards: [string, any, string][] = [
    ['Pacientes activos', k.active_patients, 'patients'], ['Nuevos este mes', k.new_patients_month, 'patients'], ['Tratamientos en curso', k.active_treatments, 'treatments'],
    [d.scopedTo ? 'Mis citas de hoy' : 'Citas de hoy', k.appointments_today, 'appointments'], ['Sesiones del mes', k.sessions_month, 'clock'],
    ...(k.income_month !== undefined ? [['Ingresos del mes', money(k.income_month), 'money'], ['Saldos por cobrar', money(k.pending_balance), 'sales']] as [string, any, string][] : []),
    ['Alertas activas', d.alertsTotal, 'alerts'],
  ];
  const today0 = new Date().toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const today = today0.charAt(0).toUpperCase() + today0.slice(1);
  return (
    <div className="stack">
      <div className="page-head"><div><span className="eyebrow">HOY EN {identity.name.toUpperCase()}</span><h1>Hola, {user?.fullName.split(' ')[0]}.</h1><p>{today}</p></div></div>
      <UnclosedBanner />
      <div className="grid g4">{cards.map(([l, v, ic]) => l === 'Saldos por cobrar'
        ? <Link key={l} href="/sales?tab=receivables" className="card kpi kpi-link" title="Ver qué pacientes deben y cuánto"><div className="ic"><Icon name={ic} /></div><div className="v">{v}</div><div className="l">{l} →</div></Link>
        : <div key={l} className="card kpi"><div className="ic"><Icon name={ic} /></div><div className="v">{v}</div><div className="l">{l}</div></div>)}</div>
      <div className="grid g2">
        <div className="card">
          <div className="row between"><h3>{d.scopedTo ? 'Mi agenda de hoy' : 'Agenda de hoy'}</h3><Link href="/appointments" className="small">Ver agenda →</Link></div>
          {!d.today.length && <div className="empty">{d.scopedTo ? 'No tiene citas para hoy' : 'No hay citas para hoy'}</div>}
          {d.today.map((a: any) => (
            <div key={a.id} className="alert-row">
              <div style={{ width: 84, fontWeight: 600, whiteSpace: 'nowrap' }}>{fmtTime(a.startsAt)}</div>
              <div className="grow"><Link href={`/patients/${a.patientId}`}>{a.firstName} {a.lastName}</Link><div className="small muted">{a.treatment || 'Cita'}{d.scopedTo ? '' : ` · ${a.physio}`}</div></div>
              <Pill value={isLate(a) ? 'warn' : a.status} label={stLabel(a, L.appointment)} />
            </div>
          ))}
        </div>
        <div className="card">
          <div className="row between"><h3>Alertas prioritarias</h3><Link href="/alerts" className="small">Ver todas →</Link></div>
          {!d.topAlerts.length && <div className="empty">Sin alertas 🎉</div>}
          {d.topAlerts.map((a: any, i: number) => (
            <div key={i} className="alert-row"><span className={'dot ' + a.severity} /><div><b>{a.title}</b><div className="small muted">{a.detail}</div></div></div>
          ))}
        </div>
      </div>
      <div className="grid g2">
        <div className="card"><h3>Sesiones por tratamiento (30 días)</h3><BarChart data={d.byTreatment} /></div>
        <div className="card"><h3>Pacientes nuevos (6 meses)</h3><BarChart data={d.patientsPerMonth} color="#38a9d6" /></div>
      </div>
      {d.income && <div className="card"><h3>Ingresos por cobros (6 meses)</h3><BarChart data={d.income} color="#d9a21b" fmt={money} /></div>}
    </div>
  );
}
