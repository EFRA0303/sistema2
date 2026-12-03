import type { FieldDef } from '@/components/CrudTable';
import { opts } from './format';

export const PATIENT_FIELDS: FieldDef[] = [
  { name: 'photo', label: 'Foto de perfil', type: 'photo', avatar: 'patients', full: true },
  { name: 'firstName', label: 'Nombres', required: true },
  { name: 'lastName', label: 'Apellidos', required: true },
  { name: 'documentId', label: 'Documento de identidad' },
  { name: 'birthDate', label: 'Fecha de nacimiento', type: 'date' },
  { name: 'gender', label: 'Sexo', type: 'select', options: opts('gender') },
  { name: 'phone', label: 'Teléfono / WhatsApp', type: 'phone' },
  { name: 'email', label: 'Correo', type: 'email' },
  { name: 'occupation', label: 'Ocupación' },
  { name: 'address', label: 'Dirección', full: true },
  { name: 'generalNotes', label: 'Observaciones generales', type: 'textarea' },
];

export const PHYSIO_FIELD: FieldDef = {
  name: 'physiotherapistId', label: 'Fisioterapeuta', type: 'select',
  optionsFrom: { endpoint: 'physiotherapists', label: (r) => r.fullName, params: { active: true } },
};
