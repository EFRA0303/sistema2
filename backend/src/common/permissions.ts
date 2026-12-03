export const ACTIONS = ['view', 'create', 'edit', 'delete', 'authorize'] as const;
export type Action = (typeof ACTIONS)[number];

export const MODULES: Record<string, string> = {
  dashboard: 'Dashboard y alertas',
  patients: 'Pacientes (expediente)',
  files: 'Fotografías y documentos',
  consents: 'Consentimientos informados',
  assessments: 'Valoraciones',
  measurements: 'Medidas corporales',
  'patient-treatments': 'Tratamientos del paciente',
  sessions: 'Sesiones',
  appointments: 'Citas',
  absences: 'Ausencias y cambio de fisioterapeuta',
  catalog: 'Catálogo (servicios, paquetes, promociones)',
  physiotherapists: 'Fisioterapeutas',
  inventory: 'Productos e inventario',
  sales: 'Recibos de pago y cobros',
  accounting: 'Contabilidad (ingresos, egresos y caja)',
  users: 'Usuarios y roles',
  audit: 'Auditoría',
  reports: 'Reportes',
  company: 'Empresa y apariencia del login',
};
