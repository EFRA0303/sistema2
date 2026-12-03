'use client';
import { StatusMenu, ACTIVE_OPTS } from '@/components/StatusMenu';
import { PhysioCard, PhysioAvatarButton } from '@/components/PhysioCard';
import { PhoneText } from '@/components/Phone';
import { useState } from 'react';
import { CrudTable } from '@/components/CrudTable';
import { apptColumns } from '@/components/patient/tabs3';
import { AppointmentActions } from '@/components/AppointmentActions';
import { Modal, Pill, Tabs } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { Availability } from '@/components/Availability';
import { Absences } from '@/components/Absences';
import { fmtDateTime } from '@/lib/format';

function Detail({ p, onClose }: { p: any; onClose: () => void }) {
  const { can } = useAuth();
  const [tab, setTab] = useState('agenda');
  return (
    <Modal title={p.fullName} onClose={onClose} wide>
      <Tabs tabs={[['agenda', 'Agenda'], ['history', 'Historial de atenciones']]} value={tab} onChange={setTab} />
      {tab === 'agenda'
        ? <CrudTable endpoint="appointments" module="appointments" hideAdd allowEdit={false} query={{ physiotherapistId: p.id, from: new Date().toISOString() }} columns={apptColumns(true)} rowActions={(r, rl) => can('appointments', 'edit') ? <AppointmentActions row={r} reload={rl} /> : null} emptyText="Sin citas próximas" fields={[]} />
        : <CrudTable endpoint="sessions" module="sessions" hideAdd allowEdit={false} query={{ physiotherapistId: p.id }} fields={[]} emptyText="Aún no registra sesiones"
          columns={[{ key: 'd', label: 'Fecha', render: (r) => fmtDateTime(r.sessionAt) }, { key: 'p', label: 'Paciente', render: (r) => `${r.patient?.firstName} ${r.patient?.lastName}` }, { key: 't', label: 'Tratamiento', render: (r) => r.treatment?.name }, { key: 'n', label: 'N°', render: (r) => r.sessionNumber ?? '—' }]} />}
    </Modal>
  );
}

export default function PhysioPage() {
  const { can } = useAuth();
  const [sel, setSel] = useState<any>(); const [card, setCard] = useState<any>(); const [rk, setRk] = useState(0); const [view, setView] = useState('list');
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Fisioterapeutas</h1><p>Especialidades, disponibilidad, agenda e historial de atenciones (trazabilidad por sesión)</p></div></div>
      <Tabs tabs={[['list', 'Fisioterapeutas'], ['availability', 'Disponibilidad'], ...(can('absences', 'view') ? [['absences', 'Ausencias']] as [string, string][] : [])]} value={view} onChange={setView} />
      {view === 'availability' ? <Availability /> : view === 'absences' ? <Absences /> : <>
      <CrudTable endpoint="physiotherapists" module="physiotherapists" noun="fisioterapeuta" addLabel="Nuevo fisioterapeuta" searchable refreshKey={rk}
        fields={[
          { name: 'photo', label: 'Foto de perfil', type: 'photo', avatar: 'physiotherapists', full: true },
          { name: 'fullName', label: 'Nombre completo', required: true }, { name: 'license', label: 'N° de matrícula' }, { name: 'phone', label: 'Teléfono', type: 'phone' },
          { name: 'userId', label: 'Usuario del sistema', type: 'select', optionsFrom: { endpoint: 'users', label: (u) => `${u.fullName} (${u.email})`, params: { active: true } }, help: 'Permite preseleccionarlo al registrar sesiones' },
          { name: 'specialties', label: 'Especialidades', type: 'tags', full: true }, { name: 'bio', label: 'Nota personal · su pasión por la profesión', type: 'textarea', full: true, help: 'Máx. 800 caracteres. El propio fisioterapeuta también puede editarla desde su ficha.' },
        ]}
        columns={[{ key: 'fullName', label: 'Fisioterapeuta', render: (r) => <span className="row" style={{ gap: 10 }}><PhysioAvatarButton physio={r} size={36} onOpen={setCard} /><b>{r.fullName}</b></span> }, { key: 's', label: 'Especialidades', render: (r) => r.specialties?.join(', ') || '—' }, { key: 'license', label: 'Matrícula' }, { key: 'phone', label: 'Teléfono', render: (r) => <PhoneText value={r.phone} /> },
          { key: 'u', label: 'Usuario', render: (r) => r.user?.email ?? '—' }, { key: 'active', label: 'Estado', render: (r) => <StatusMenu endpoint="physiotherapists" row={r} field="active" options={ACTIVE_OPTS()} canEdit={can('physiotherapists', 'edit')} onDone={() => setRk((x) => x + 1)} /> }]}
        rowActions={(r) => <button className="btn link" onClick={() => setSel(r)}>Agenda / historial</button>} />
      {sel && <Detail p={sel} onClose={() => setSel(undefined)} />}
      {card && <PhysioCard physio={card} onClose={() => setCard(undefined)} onChanged={() => setRk((x) => x + 1)} />}
      </>}
    </div>
  );
}
