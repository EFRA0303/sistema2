'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { L, age, fmtDate, fmtDateTime, money, opts } from '@/lib/format';
import { Err, Pill, Tabs } from '@/components/ui';
import { OverviewTab, ClinicalTab, AssessmentsTab, MeasurementsTab } from '@/components/patient/tabs1';
import { PhotosTab, DocumentsTab } from '@/components/patient/tabs2';
import { TreatmentsTab, SessionsTab, AppointmentsTab, PaymentsTab } from '@/components/patient/tabs3';

export default function PatientPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const [data, setData] = useState<any>();
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('overview');

  const load = useCallback(() => api(`/patients/${id}/expediente`).then(setData).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  if (err) return <Err msg={err} />;
  if (!data) return <div className="empty">Cargando expediente…</div>;
  const p = data.patient;
  const allergies = data.medicalRecord?.allergies;

  const tabs: [string, string, boolean][] = [
    ['overview', 'Resumen', true], ['clinical', 'Historial clínico', true], ['assessments', 'Valoraciones', can('assessments')],
    ['measures', 'Medidas y evolución', can('measurements')], ['photos', 'Fotografías', can('files')], ['docs', 'Documentos y consentimientos', can('files') || can('consents')],
    ['treatments', 'Tratamientos', can('patient-treatments')], ['sessions', 'Sesiones', can('sessions')], ['appointments', 'Citas', can('appointments')], ['payments', 'Cobros', can('sales')],
  ];
  const visible = tabs.filter((t) => t[2]).map(([k, l]) => [k, l] as [string, string]);
  const props = { patientId: id, data, reload: load };

  return (
    <div className="stack">
      <div className="card">
        <div className="row between wrap">
          <div>
            <div className="small muted">{p.code} · <Link href="/patients">← Pacientes</Link></div>
            <h1>{p.firstName} {p.lastName}</h1>
            <div className="muted">{[age(p.birthDate) != null && `${age(p.birthDate)} años`, L.gender[p.gender], p.phone, p.documentId].filter(Boolean).join(' · ')}</div>
          </div>
          <div className="row wrap no-print">
            <Pill value={p.status} label={L.patient[p.status]} />
            <button className="btn sm" onClick={() => window.print()}>Imprimir expediente</button>
          </div>
        </div>
        <div className="row wrap" style={{ marginTop: 12 }}>
          {allergies && <span className="pill bad">⚠ Alergias: {allergies}</span>}
          {data.counts.pending_consents > 0 && <span className="pill warn">{data.counts.pending_consents} consentimiento(s) pendiente(s)</span>}
          {data.balance > 0 && <span className="pill warn">Saldo pendiente {money(data.balance)}</span>}
          {data.nextAppointment ? <span className="pill info">Próxima cita: {fmtDateTime(data.nextAppointment.startsAt)}</span> : <span className="pill mute">Sin próxima cita</span>}
          {data.counts.no_shows > 0 && <span className="pill mute">{data.counts.no_shows} inasistencia(s)</span>}
        </div>
      </div>
      <Tabs tabs={visible} value={tab} onChange={setTab} />
      {tab === 'overview' && <OverviewTab {...props} />}
      {tab === 'clinical' && <ClinicalTab {...props} />}
      {tab === 'assessments' && <AssessmentsTab {...props} />}
      {tab === 'measures' && <MeasurementsTab {...props} />}
      {tab === 'photos' && <PhotosTab {...props} />}
      {tab === 'docs' && <DocumentsTab {...props} />}
      {tab === 'treatments' && <TreatmentsTab {...props} />}
      {tab === 'sessions' && <SessionsTab {...props} />}
      {tab === 'appointments' && <AppointmentsTab {...props} />}
      {tab === 'payments' && <PaymentsTab {...props} />}
    </div>
  );
}
