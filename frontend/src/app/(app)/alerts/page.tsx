'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

const TYPES: Record<string, string> = {
  patient_absent: 'Pacientes sin asistir', no_show: 'Inasistencias recientes', no_next_appointment: 'Pacientes sin próxima cita',
  package_expiring: 'Paquetes por vencer / vencidos', sessions_exhausted: 'Sesiones agotadas', consent_pending: 'Consentimientos pendientes',
  assessment_due: 'Valoraciones pendientes de actualización', low_stock: 'Inventario bajo', product_expired: 'Productos vencidos', product_expiring: 'Productos por vencer',
};

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<any[]>();
  const [type, setType] = useState('');
  useEffect(() => { api('/alerts').then(setAlerts); }, []);
  if (!alerts) return <div className="empty">Cargando…</div>;
  const counts: Record<string, number> = {};
  alerts.forEach((a) => (counts[a.type] = (counts[a.type] || 0) + 1));
  const shown = alerts.filter((a) => !type || a.type === type);
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Alertas del sistema</h1><p>{alerts.length} alertas activas, calculadas en tiempo real</p></div></div>
      <div className="row wrap">
        <button className={'btn sm' + (!type ? ' primary' : '')} onClick={() => setType('')}>Todas ({alerts.length})</button>
        {Object.entries(counts).map(([t, n]) => <button key={t} className={'btn sm' + (type === t ? ' primary' : '')} onClick={() => setType(t)}>{TYPES[t] || t} ({n})</button>)}
      </div>
      <div className="card">
        {!shown.length && <div className="empty">Sin alertas</div>}
        {shown.map((a, i) => (
          <div key={i} className="alert-row">
            <span className={'dot ' + a.severity} />
            <div className="grow"><b>{a.title}</b><div className="small muted">{a.detail}</div></div>
            {a.link && <Link href={a.link} className="small nowrap">Abrir →</Link>}
          </div>
        ))}
      </div>
    </div>
  );
}
