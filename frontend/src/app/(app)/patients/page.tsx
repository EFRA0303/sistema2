'use client';
import { CrudTable } from '@/components/CrudTable';
import { PATIENT_FIELDS } from '@/lib/patientFields';
import { Pill } from '@/components/ui';
import { L, age, fmtDate, opts } from '@/lib/format';

export default function PatientsPage() {
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Pacientes</h1><p>Expediente único de cada paciente: historial, evolución, tratamientos y sesiones</p></div></div>
      <CrudTable
        endpoint="patients" module="patients" noun="paciente" addLabel="Nuevo paciente" searchable allowEdit={false}
        filters={[{ name: 'status', label: 'Estado', options: opts('patient') }]}
        rowHref={(r) => `/patients/${r.id}`} fields={PATIENT_FIELDS} emptyText="No hay pacientes que coincidan"
        columns={[
          { key: 'code', label: 'Código' },
          { key: 'name', label: 'Paciente', render: (r) => <b>{r.firstName} {r.lastName}</b> },
          { key: 'documentId', label: 'Documento' },
          { key: 'age', label: 'Edad', render: (r) => age(r.birthDate) ?? '—' },
          { key: 'phone', label: 'Teléfono' },
          { key: 'createdAt', label: 'Registro', render: (r) => fmtDate(r.createdAt) },
          { key: 'status', label: 'Estado', render: (r) => <Pill value={r.status} label={L.patient[r.status]} /> },
        ]}
      />
    </div>
  );
}
