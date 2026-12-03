'use client';
import { StatusMenu, PATIENT_OPTS, patientMenu } from '@/components/StatusMenu';
import { Avatar } from '@/components/Avatar';
import { PhoneText } from '@/components/Phone';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { L, age, hasAllergy, apptSvc, fmtDate, fmtDateTime, fmtTime, money, opts } from '@/lib/format';

const ago = (d: string) => { const n = Math.floor((Date.now() - +new Date(d)) / 86400000); return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`; };
import { Err, Pill, Tabs } from '@/components/ui';
import { PatientAccess } from '@/components/PatientAccess';
import { OverviewTab, ClinicalTab, AssessmentsTab, MeasurementsTab } from '@/components/patient/tabs1';
import { PhotosTab } from '@/components/patient/tabs2';
import { PurchaseModal, TreatmentsTab, SessionsTab, AppointmentsTab, PaymentsTab, APPT_FIELDS } from '@/components/patient/tabs3';
import { FormModal } from '@/components/CrudTable';
import { ApptSlots } from '@/components/ApptSlots';
import { WhatsAppConfirm } from '@/components/WhatsAppConfirm';

export default function PatientPage() {
  const { id } = useParams<{ id: string }>();
  const { can, user } = useAuth();
  const [data, setData] = useState<any>();
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('overview'); const [newAppt, setNewAppt] = useState(false); const [buy, setBuy] = useState(false); const [created, setCreated] = useState<any>(null);
  // Permite llegar a una pestaña concreta desde otra pantalla: /patients/<id>?tab=appointments
  useEffect(() => { const t = new URLSearchParams(window.location.search).get('tab'); if (t) setTab(t); }, [id]);
  useEffect(() => { const h = (e: any) => { if (e?.detail) { setTab(String(e.detail)); window.scrollTo({ top: 400, behavior: 'smooth' }); } }; window.addEventListener('patient-tab', h); return () => window.removeEventListener('patient-tab', h); }, []);
  useEffect(() => { const h = () => setNewAppt(true); window.addEventListener('patient-new-appt', h); return () => window.removeEventListener('patient-new-appt', h); }, []);

  const load = useCallback(() => api(`/patients/${id}/expediente`).then(setData).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  if (err) return <Err msg={err} />;
  if (!data) return <div className="empty">Cargando expediente…</div>;
  const p = data.patient;
  const allergies = String(data.medicalRecord?.allergies ?? '').trim();
  // vacío o expresiones como «ninguna», «no», «n/a» = sin alergias
  const noAllergies = !hasAllergy(allergies);

  const tabs: [string, string, boolean][] = [
    ['overview', 'Resumen', true], ['clinical', 'Antecedentes', true], ['assessments', 'Valoraciones', can('assessments')],
    ['treatments', 'Tratamientos', can('patient-treatments')], ['sessions', 'Sesiones', can('sessions')], ['measures', 'Medidas y evolución', can('measurements')],
    ['photos', 'Fotografías', can('files')], ['appointments', 'Citas', can('appointments')],
    ['payments', 'Pagos', can('sales')],
  ];

  const visible = tabs.filter((t) => t[2]).map(([k, l]) => [k, l] as [string, string]);
  const props = { patientId: id, data, reload: load };

  return (
    <div className="stack">
      <section className="ph2">
        <div className="ph2-main">
          <div className="ph2-av"><Avatar kind="patients" id={p.id} photoAt={p.photoAt} name={`${p.firstName} ${p.lastName}`} size={96} />{p.status === 'active' && <i className="ph2-ok" title="Activo">✓</i>}</div>
          <div className="ph2-info">
            <div className="ph2-crumb"><span className="ph2-code">{p.code}</span><Link href="/patients" className="ph2-back">← Pacientes</Link>
              <span className="ph2-ibs no-print"><button type="button" className="ib" data-tip="Imprimir expediente" aria-label="Imprimir expediente" onClick={() => window.print()}><svg viewBox="0 0 24 24" aria-hidden="true" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><rect x="7" y="14" width="10" height="7" rx="1.5" /></svg></button>{can('users', 'create') && <PatientAccess patient={p} compact />}{can('patient-treatments', 'create') && <button type="button" className="ib on-brand" data-tip="Adquirir tratamiento o paquete" aria-label="Adquirir tratamiento o paquete" onClick={() => setBuy(true)}><svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 12.500c-1.600-1-2.600-2.600-2.600-4.300 0-1 .5-2 1.200-2.700.4.900 1 1.400 1.400 1.800.4-.4 1-.9 1.400-1.800.7.700 1.200 1.700 1.200 2.700 0 1.700-1 3.300-2.600 4.300z" /><path d="M9.400 9.300C8 9.300 6.800 10 6.200 11c1 .4 2.300.5 3.500.1M14.600 9.300c1.400 0 2.600.7 3.200 1.700-1 .4-2.300.5-3.500.1" /><path d="M3 16.500h2.500l3 1.500h4.200c.8 0 1.300.5 1.300 1.100s-.5 1.100-1.300 1.100H9.800M13.500 19.200l5.700-3.200c.7-.4 1.500-.1 1.800.5.300.5.100 1.100-.4 1.500L14 21.500l-5.500-.3" /></svg></button>}</span></div>
            <h1>{p.firstName} {p.lastName}</h1>
            <div className="ph2-meta">
              {age(p.birthDate) != null && <span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>{age(p.birthDate)} años</span>}
              {p.gender && <span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>{L.gender[p.gender]}</span>}
              {p.documentId && <span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2"/><path d="M14 10h4M14 14h4M6 16c.6-1.5 1.6-2 3-2s2.400.5 3 2"/></svg>{p.documentId}</span>}
            </div>
            {p.phone && <div className="ph2-meta"><span className="ph2-ph"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg><span className="wa-cell"><PhoneText value={p.phone} /><WhatsAppButton phone={p.phone} firstName={p.firstName} lastName={p.lastName} /></span></span></div>}
            <div className="ph2-chips">
              <StatusMenu endpoint="patients" row={p} options={patientMenu(p.status, user?.role === 'Administrador')} display={PATIENT_OPTS} onDone={() => load()} canEdit={can('patients', 'edit') && (p.status !== 'blocked' || user?.role === 'Administrador')} />
              {p.statusReason && (p.status === 'paused' || p.status === 'blocked') && <span className="pill mute" title="Motivo">Motivo: {p.statusReason}{p.statusUntil ? ` · regreso est.: ${fmtDate(p.statusUntil)}` : ''}</span>}
              {!noAllergies && <span className="pill bad">⚠ Alergias: {allergies}</span>}
            </div>
          </div>
        </div>
        <div className="ph2-side">
          <div className="ph2-tiles">
            <div className="ph2-tile"><div className="ph2-tl"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4"/></svg>Última visita</div>
              {data.lastSession
                ? <><div className="ph2-dt"><b>{fmtDate(data.lastSession.sessionAt)}</b><span>{ago(data.lastSession.sessionAt)}</span></div>{data.lastSession.treatment?.name && <span className="ph2-svc">{data.lastSession.treatment.name}</span>}</>
                : <div className="ph2-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><b>Sin visitas registradas</b><span>Se mostrará cuando asista.</span></div>}</div>
            {data.nextAppointment ? (
              <div className="ph2-tile on"><div className="ph2-tl"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>Próxima cita</div>
                <div className="ph2-dt"><b>{fmtDate(data.nextAppointment.startsAt)}</b><span>{fmtTime(data.nextAppointment.startsAt)}–{fmtTime(data.nextAppointment.endsAt)}</span></div>
                {apptSvc(data.nextAppointment, '') && <span className="ph2-svc">{apptSvc(data.nextAppointment, '')}</span>}
                <div className="row no-print" style={{ gap: 8, marginTop: 6 }}>
                  <Pill value={data.nextAppointment.status} label={L.appointment[data.nextAppointment.status]} />
                  {can('appointments') && <button className="btn sm" onClick={() => { setTab('appointments'); window.scrollTo({ top: 400, behavior: 'smooth' }); }}>Gestionar cita</button>}
                </div></div>
            ) : (
              <div className="ph2-tile empty"><div className="ph2-tl"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>Próxima cita</div>
                <div className="ph2-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M12 13v5M9.5 15.5h5"/></svg>
                  <b>{data.lastSession ? 'Sin próxima cita' : 'Aún no tiene citas'}</b>
                  <span>{data.lastSession ? 'Programa su siguiente visita al SPA.' : 'Programa su primera visita al SPA.'}</span></div>
                {can('appointments', 'create') && <button className="btn primary sm no-print" style={{ marginTop: 8 }} onClick={() => setNewAppt(true)}>{data.lastSession ? 'Agendar cita' : 'Agendar primera cita'}</button>}
              </div>
            )}
          </div>
          <div className="ph2-notes">
            {data.counts.pending_consents > 0 && <span className="pill warn">{data.counts.pending_consents} consentimiento(s) pendiente(s)</span>}
            {data.balance > 0 && <span className="pill warn">Saldo pendiente {money(data.balance)}</span>}
            {data.counts.no_shows > 0 && <span className="pill mute">{data.counts.no_shows} inasistencia(s)</span>}
          </div>
        </div>
      </section>
      {newAppt && <FormModal title="Agendar cita" patientId={id} wide fields={APPT_FIELDS.filter((f) => f.name !== 'patientId') as any} notes={(v, set) => <ApptSlots values={v} set={set} />}
        onSubmit={async (b) => { const res = await api('/appointments', { method: 'POST', body: { ...b, patientId: id } }); setCreated(res); setNewAppt(false); load(); }} onClose={() => setNewAppt(false)} />}
      {buy && <PurchaseModal patientId={p.id} onClose={() => setBuy(false)} onDone={() => { load(); setTab('treatments'); }} />}
      {created && <WhatsAppConfirm appt={created} onClose={() => setCreated(null)} />}
      <Tabs tabs={visible} value={tab} onChange={setTab} />
      {tab === 'overview' && <OverviewTab {...props} />}
      {tab === 'clinical' && <ClinicalTab {...props} />}
      {tab === 'assessments' && <AssessmentsTab {...props} />}
      {tab === 'measures' && <MeasurementsTab {...props} />}
      {tab === 'photos' && <PhotosTab {...props} />}
      {tab === 'treatments' && <TreatmentsTab {...props} />}
      {tab === 'sessions' && <SessionsTab {...props} />}
      {tab === 'appointments' && <AppointmentsTab {...props} />}
      {tab === 'payments' && <PaymentsTab {...props} />}
    </div>
  );
}
