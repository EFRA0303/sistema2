'use client';
import { useState } from 'react';
import { CrudTable } from '@/components/CrudTable';
import { apptColumns } from '@/components/patient/tabs3';
import { AppointmentActions } from '@/components/AppointmentActions';
import { Modal, Pill, Tabs } from '@/components/ui';
import { useAuth } from '@/lib/auth';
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
  const [sel, setSel] = useState<any>();
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Fisioterapeutas</h1><p>Especialidades, agenda e historial de atenciones (trazabilidad por sesión)</p></div></div>
      <CrudTable endpoint="physiotherapists" module="physiotherapists" noun="fisioterapeuta" addLabel="Nuevo fisioterapeuta" searchable
        fields={[
          { name: 'fullName', label: 'Nombre completo', required: true }, { name: 'license', label: 'N° de matrícula' }, { name: 'phone', label: 'Teléfono' },
          { name: 'userId', label: 'Usuario del sistema', type: 'select', optionsFrom: { endpoint: 'users', label: (u) => `${u.fullName} (${u.email})`, params: { active: true } }, help: 'Permite preseleccionarlo al registrar sesiones' },
          { name: 'specialties', label: 'Especialidades', type: 'tags', full: true }, { name: 'active', label: 'Estado', type: 'checkbox', placeholder: 'Activo', default: true },
        ]}
        columns={[{ key: 'fullName', label: 'Fisioterapeuta', render: (r) => <b>{r.fullName}</b> }, { key: 's', label: 'Especialidades', render: (r) => r.specialties?.join(', ') || '—' }, { key: 'license', label: 'Matrícula' }, { key: 'phone', label: 'Teléfono' },
          { key: 'u', label: 'Usuario', render: (r) => r.user?.email ?? '—' }, { key: 'active', label: 'Estado', render: (r) => <Pill value={r.active ? 'ok' : 'mute'} label={r.active ? 'Activo' : 'Inactivo'} /> }]}
        rowActions={(r) => <button className="btn link" onClick={() => setSel(r)}>Agenda / historial</button>} />
      {sel && <Detail p={sel} onClose={() => setSel(undefined)} />}
    </div>
  );
}
