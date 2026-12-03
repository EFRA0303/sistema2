'use client';
import { Avatar } from '@/components/Avatar';
import { CrudTable } from '@/components/CrudTable';
import { PATIENT_FIELDS } from '@/lib/patientFields';
import { StatusMenu, PATIENT_OPTS, patientMenu } from '@/components/StatusMenu';
import { useAuth } from '@/lib/auth';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { PhoneText } from '@/components/Phone';
import { L, age, fmtDate, opts } from '@/lib/format';

export default function PatientsPage() {
  const { can, user } = useAuth();
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Pacientes</h1><p>Expediente único de cada paciente: historial, evolución, tratamientos y sesiones</p></div></div>
      <CrudTable
        endpoint="patients" module="patients" noun="paciente" addLabel="Nuevo paciente" searchable allowEdit={false}
        filters={[{ name: 'status', label: 'Estado', options: opts('patient') }]}
        rowHref={(r) => `/patients/${r.id}`} fields={PATIENT_FIELDS} emptyText="No hay pacientes que coincidan"
        columns={[
          { key: 'code', label: 'Código' },
          { key: 'name', label: 'Paciente', render: (r) => <span className="row" style={{ gap: 10, whiteSpace: "nowrap" }}><Avatar kind="patients" id={r.id} photoAt={r.photoAt} name={`${r.firstName} ${r.lastName}`} size={36} /><b>{r.firstName} {r.lastName}</b></span> },
          { key: 'documentId', label: 'Documento' },
          { key: 'age', label: 'Edad', render: (r) => age(r.birthDate) ?? '—' },
          { key: 'phone', label: 'Teléfono', render: (r) => <span className="wa-cell"><PhoneText value={r.phone} /><WhatsAppButton phone={r.phone} firstName={r.firstName} lastName={r.lastName} /></span> },
          { key: 'createdAt', label: 'Registro', render: (r) => fmtDate(r.createdAt) },
          { key: 'status', label: 'Estado', render: (r) => <StatusMenu endpoint="patients" row={r} options={patientMenu(r.status, user?.role === 'Administrador')} display={PATIENT_OPTS} tip={r.statusReason ? `${r.statusReason}${r.statusUntil ? ' · regreso estimado: ' + fmtDate(r.statusUntil) : ''}` : undefined} canEdit={can('patients', 'edit') && (r.status !== 'blocked' || user?.role === 'Administrador')} /> },
        ]}
      />
    </div>
  );
}
