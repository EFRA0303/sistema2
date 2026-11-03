import type { FieldDef } from '@/components/CrudTable';
import { opts } from './format';

export const PATIENT_FIELDS: FieldDef[] = [
  { name: 'firstName', label: 'Nombres', required: true },
  { name: 'lastName', label: 'Apellidos', required: true },
  { name: 'documentId', label: 'Documento de identidad' },
  { name: 'birthDate', label: 'Fecha de nacimiento', type: 'date' },
  { name: 'gender', label: 'Sexo', type: 'select', options: opts('gender') },
  { name: 'phone', label: 'Teléfono / WhatsApp' },
  { name: 'email', label: 'Correo', type: 'email' },
  { name: 'occupation', label: 'Ocupación' },
  { name: 'address', label: 'Dirección', full: true },
  { name: 'status', label: 'Estado', type: 'select', options: opts('patient'), default: 'active' },
  { name: 'generalNotes', label: 'Observaciones generales', type: 'textarea' },
];

export const PHYSIO_FIELD: FieldDef = {
  name: 'physiotherapistId', label: 'Fisioterapeuta', type: 'select',
  optionsFrom: { endpoint: 'physiotherapists', label: (r) => r.fullName, params: { active: true } },
};
