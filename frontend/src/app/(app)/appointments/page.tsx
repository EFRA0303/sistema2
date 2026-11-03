'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CrudTable, FormModal } from '@/components/CrudTable';
import { AppointmentActions } from '@/components/AppointmentActions';
import { APPT_FIELDS, apptColumns } from '@/components/patient/tabs3';
import { Modal, Pill, Tabs } from '@/components/ui';
import { L, fmtDate, fmtDateTime, fmtTime, opts } from '@/lib/format';

const monday = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

function Week() {
  const { can } = useAuth();
  const [start, setStart] = useState(monday(new Date()));
  const [rows, setRows] = useState<any[]>([]);
  const [physios, setPhysios] = useState<any[]>([]); const [ph, setPh] = useState('');
  const [sel, setSel] = useState<any>(); const [neu, setNeu] = useState(false);
  const end = new Date(start); end.setDate(end.getDate() + 7);
  const load = useCallback(() => api('/appointments', { query: { from: start.toISOString(), to: end.toISOString(), physiotherapistId: ph || undefined, limit: 500 } }).then((r) => setRows(r.data)), [start, ph]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api('/physiotherapists', { query: { active: true } }).then((r) => setPhysios(r.data)).catch(() => {}); }, []);
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d; });
  const shift = (n: number) => setStart((s) => { const d = new Date(s); d.setDate(d.getDate() + n * 7); return d; });
  const isToday = (d: Date) => d.toDateString() === new Date().toDateString();
  return (
    <div className="stack">
      <div className="row between wrap">
        <div className="row"><button className="btn" onClick={() => shift(-1)}>←</button><button className="btn" onClick={() => setStart(monday(new Date()))}>Hoy</button><button className="btn" onClick={() => shift(1)}>→</button>
          <b>{fmtDate(days[0])} – {fmtDate(days[6])}</b>
          <select className="input" style={{ width: 'auto' }} value={ph} onChange={(e) => setPh(e.target.value)}><option value="">Todos los fisioterapeutas</option>{physios.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</select></div>
        {can('appointments', 'create') && <button className="btn primary" onClick={() => setNeu(true)}>+ Nueva cita</button>}
      </div>
      <div className="cal">
        {days.map((d) => (
          <div key={d.toISOString()} className={'cal-day' + (isToday(d) ? ' today' : '')}>
            <h4>{d.toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric', month: 'short' })}</h4>
            {rows.filter((r) => new Date(r.startsAt).toDateString() === d.toDateString()).map((r) => (
              <div key={r.id} className={'ev ' + r.status} onClick={() => setSel(r)}>
                <b>{fmtTime(r.startsAt)}</b> {r.patient?.firstName} {r.patient?.lastName?.split(' ')[0]}<div className="muted">{r.treatment?.name ?? 'Cita'} · {r.physiotherapist?.fullName.replace('Lic. ', '')}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
      {sel && (
        <Modal title="Detalle de la cita" onClose={() => setSel(undefined)}>
          <dl className="dl">
            <dt>Paciente</dt><dd><Link href={`/patients/${sel.patientId}`}>{sel.patient?.firstName} {sel.patient?.lastName}</Link></dd>
            <dt>Horario</dt><dd>{fmtDateTime(sel.startsAt)} – {fmtTime(sel.endsAt)}</dd><dt>Tratamiento</dt><dd>{sel.treatment?.name ?? '—'}</dd>
            <dt>Fisioterapeuta</dt><dd>{sel.physiotherapist?.fullName}</dd><dt>Estado</dt><dd><Pill value={sel.status} label={L.appointment[sel.status]} /></dd>
            {sel.cancelReason && <><dt>Motivo cancelación</dt><dd>{sel.cancelReason}</dd></>}<dt>Notas</dt><dd>{sel.notes || '—'}</dd>
          </dl>
          <div className="row wrap" style={{ marginTop: 14 }}><AppointmentActions row={sel} reload={() => { setSel(undefined); load(); }} /></div>
        </Modal>
      )}
      {neu && <FormModal title="Nueva cita" fields={APPT_FIELDS} onSubmit={async (b) => { await api('/appointments', { method: 'POST', body: b }); load(); }} onClose={() => setNeu(false)} />}
    </div>
  );
}

export default function AppointmentsPage() {
  const [tab, setTab] = useState('week');
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Citas</h1><p>Agenda de fisioterapeutas: confirmación, reprogramación, cancelación y control de asistencia</p></div></div>
      <Tabs tabs={[['week', 'Calendario semanal'], ['list', 'Lista']]} value={tab} onChange={setTab} />
      {tab === 'week' ? <Week /> : (
        <CrudTable endpoint="appointments" module="appointments" noun="cita" addLabel="Nueva cita" fields={APPT_FIELDS} columns={apptColumns(true)}
          filters={[{ name: 'status', label: 'Estado', options: opts('appointment') }]} rowActions={(r, rl) => <AppointmentActions row={r} reload={rl} />} />
      )}
    </div>
  );
}
