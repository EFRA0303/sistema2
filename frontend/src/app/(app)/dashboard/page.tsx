'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtTime, money, L } from '@/lib/format';
import { BarChart, Pill } from '@/components/ui';

export default function Dashboard() {
  const { user } = useAuth();
  const [d, setD] = useState<any>();
  const [err, setErr] = useState('');
  useEffect(() => { api('/dashboard').then(setD).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="err">{err}</div>;
  if (!d) return <div className="empty">Cargando…</div>;
  const k = d.kpi;
  const cards: [string, any, string?][] = [
    ['Pacientes activos', k.active_patients], ['Nuevos este mes', k.new_patients_month], ['Tratamientos en curso', k.active_treatments],
    ['Citas de hoy', k.appointments_today], ['Sesiones del mes', k.sessions_month],
    ...(k.income_month !== undefined ? [['Ingresos del mes', money(k.income_month)], ['Saldos por cobrar', money(k.pending_balance)]] as [string, any][] : []),
    ['Alertas activas', d.alertsTotal],
  ];
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Hola, {user?.fullName.split(' ')[0]}</h1><p>Resumen del seguimiento de pacientes</p></div></div>
      <div className="grid g4">{cards.map(([l, v]) => <div key={l} className="card kpi"><div className="v">{v}</div><div className="l">{l}</div></div>)}</div>
      <div className="grid g2">
        <div className="card">
          <div className="row between"><h3>Agenda de hoy</h3><Link href="/appointments" className="small">Ver agenda →</Link></div>
          {!d.today.length && <div className="empty">No hay citas para hoy</div>}
          {d.today.map((a: any) => (
            <div key={a.id} className="alert-row">
              <div style={{ width: 84, fontWeight: 600, whiteSpace: 'nowrap' }}>{fmtTime(a.startsAt)}</div>
              <div className="grow"><Link href={`/patients/${a.patientId}`}>{a.firstName} {a.lastName}</Link><div className="small muted">{a.treatment || 'Cita'} · {a.physio}</div></div>
              <Pill value={a.status} label={L.appointment[a.status]} />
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
        <div className="card"><h3>Pacientes nuevos (6 meses)</h3><BarChart data={d.patientsPerMonth} color="#6aa6c9" /></div>
      </div>
      {d.income && <div className="card"><h3>Ingresos por cobros (6 meses)</h3><BarChart data={d.income} color="#9a6a12" fmt={money} /></div>}
    </div>
  );
}
