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
  catalog: 'Catálogo (servicios, paquetes, promociones)',
  physiotherapists: 'Fisioterapeutas',
  inventory: 'Productos e inventario',
  sales: 'Notas de venta y cobros',
  users: 'Usuarios y roles',
  audit: 'Auditoría',
  reports: 'Reportes',
};
