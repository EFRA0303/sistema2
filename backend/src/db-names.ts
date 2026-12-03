import { DefaultNamingStrategy, NamingStrategyInterface } from 'typeorm';

/**
 * Nombres en español de la base de datos.
 * En el código (entidades, API JSON, frontend) las propiedades conservan sus nombres; solo cambian las tablas y columnas físicas.
 * Se mantienen en inglés: id, createdAt, updatedAt, deletedAt (convención de TypeORM) y siglas (ip, sku, imc…).
 */
export const TABLAS: Record<string, string> = {
  roles: 'roles', users: 'usuarios', password_resets: 'restablecimientos_clave', audit_logs: 'auditoria',
  physiotherapists: 'fisioterapeutas', patients: 'pacientes', emergency_contacts: 'contactos_emergencia', medical_records: 'historias_clinicas',
  patient_files: 'archivos_paciente', assessments: 'valoraciones', body_measurements: 'medidas_corporales', body_measure_types: 'tipos_medida_corporal', assessment_options: 'opciones_valoracion', treatments: 'tratamientos',
  treatment_categories: 'categorias_tratamiento', product_categories: 'categorias_producto', suppliers: 'proveedores', treatment_packages: 'paquetes_tratamiento', promotions: 'promociones', informed_consents: 'consentimientos_informados',
  patient_treatments: 'tratamientos_paciente', appointments: 'citas', sessions: 'sesiones', products: 'productos', product_batches: 'lotes_producto',
  stock_movements: 'movimientos_inventario', session_products: 'productos_sesion', sale_notes: 'notas_venta', payments: 'pagos', receipts: 'recibos', expenses: 'egresos', company: 'empresa',
  staff_schedules: 'horarios_personal', staff_extra_hours: 'horas_extra_personal', staff_permissions: 'permisos_personal', business_hours: 'horario_atencion',
};

export const SECUENCIAS: Record<string, string> = { patient_code_seq: 'secuencia_codigo_paciente', sale_note_seq: 'secuencia_nota_venta' };

export const COLUMNAS: Record<string, string> = {
  abdomen: 'abdomen', action: 'accion', active: 'activo', activity: 'actividad', address: 'direccion', allergies: 'alergias', amount: 'monto',
  appointmentId: 'cita_id', arms: 'brazos', assetsVersion: 'version_recursos', attempts: 'intentos', balance: 'saldo', batchId: 'lote_id', bio: 'biografia',
  birthDate: 'fecha_nacimiento', bloodType: 'grupo_sanguineo', bmi: 'imc', bodyArea: 'zona_corporal', breakReason: 'motivo_descanso', cancelReason: 'motivo_cancelacion',
  chronicConditions: 'enfermedades_cronicas', code: 'codigo', codeHash: 'codigo_hash', concept: 'concepto', confirmTemplate: 'plantilla_confirmacion',
  contraindications: 'contraindicaciones', countryCode: 'codigo_pais', createdById: 'creado_por_id', currency: 'moneda', currentStock: 'stock_actual', date: 'fecha',
  description: 'descripcion', detail: 'detalle', diagnosis: 'diagnostico', discount: 'descuento', sessionUse: 'uso_en_sesiones', zones: 'zonas_tratadas', technique: 'tecnica', consentChecked: 'consentimiento_verificado', healthChecked: 'salud_verificada', receiptNumber: 'numero_recibo', spentOn: 'fecha_gasto', category: 'categoria', supplier: 'proveedor', discountPercent: 'porcentaje_descuento', promoType: 'tipo_promocion', promoValue: 'valor', appliesTreatments: 'aplica_tratamientos', appliesPackages: 'aplica_paquetes', treatmentIds: 'tratamientos_ids', packageIds: 'paquetes_ids',
  consentId: 'consentimiento_id', purchaseKey: 'clave_compra', documentFileId: 'archivo_documento_id', documentId: 'documento_identidad', durationMinutes: 'duracion_minutos', email: 'correo', endTime: 'hora_fin', endsAt: 'fin',
  endsOn: 'termina_el', entity: 'entidad', entityId: 'entidad_id', evolution: 'evolucion', expiresAt: 'vence_el', failedAttempts: 'intentos_fallidos',
  firstName: 'nombres', forSale: 'en_venta', fullName: 'nombre_completo', gender: 'sexo', generalNotes: 'notas_generales', goals: 'objetivos',
  hasLoginBg: 'tiene_fondo_login', hasLogo: 'tiene_logo', hasPanelBg: 'tiene_fondo_panel', height: 'estatura', hip: 'cadera', history: 'antecedentes',
  indications: 'indicaciones', intervalMinutes: 'intervalo_minutos', kind: 'clase', lastLoginAt: 'ultimo_acceso', lastName: 'apellidos',
  lastSeenAt: 'ultima_actividad', legalName: 'razon_social', legs: 'piernas', license: 'matricula', lockedAt: 'bloqueado_el', loginBgFile: 'archivo_fondo_login',
  loginEyebrow: 'login_antetitulo', loginTitle: 'login_titulo', logoFile: 'archivo_logo', lotCode: 'codigo_lote', unitCost: 'costo_unitario', lotCounter: 'contador_lotes', contactName: 'contacto', supplierId: 'proveedor_id', receivedAt: 'recibido_el', manufacturerLot: 'lote_fabricante', medications: 'medicamentos', method: 'metodo',
  mimeType: 'tipo_mime', minStock: 'stock_minimo', name: 'nombre', position: 'posicion', key: 'clave', options: 'opciones', nextReviewDate: 'proxima_revision', notes: 'notas', number: 'numero', observations: 'observaciones',
  occupation: 'ocupacion', originalName: 'nombre_original', packageId: 'paquete_id', paid: 'pagado', panelBgFile: 'archivo_fondo_panel', passwordHash: 'clave_hash',
  benefits: 'beneficios', suggestedProducts: 'productos_sugeridos', pendingReview: 'pendiente_revision', usageMode: 'modo_uso', details: 'detalles', runningLowAt: 'aviso_agotarse_el', runningLowBy: 'aviso_agotarse_por', services: 'servicios', custom: 'personalizado', patientId: 'paciente_id', patientTreatmentId: 'tratamiento_paciente_id', permissionOverrides: 'permisos_particulares', phone: 'telefono', photoAt: 'foto_el', photos: 'fotos',
  photoFile: 'archivo_foto', physiotherapistId: 'fisioterapeuta_id', price: 'precio', productId: 'producto_id', promotionId: 'promocion_id', quantity: 'cantidad',
  reason: 'motivo', receivedById: 'recibido_por_id', recommendations: 'recomendaciones', reference: 'referencia', relationship: 'parentesco',
  reminderTemplate: 'plantilla_recordatorio', receiptId: 'recibo_id', rescheduleCount: 'veces_reprogramada', rescheduleHistory: 'historial_reprogramaciones', results: 'resultados', roleId: 'rol_id', saleNoteId: 'nota_venta_id',
  salePrice: 'precio_venta', sessionAt: 'fecha_sesion', sessionId: 'sesion_id', sessionNumber: 'numero_sesion', sessions: 'sesiones', shortDescription: 'descripcion_corta',
  signedAt: 'firmado_el', size: 'tamano', stage: 'etapa', startTime: 'hora_inicio', startsAt: 'inicio', startsOn: 'inicia_el', status: 'estado', statusReason: 'motivo_estado', statusSince: 'estado_desde', statusUntil: 'retorno_estimado',
  storedName: 'nombre_almacenado', subtitle: 'subtitulo', surgeries: 'cirugias', tagline: 'eslogan', taxId: 'nit', title: 'titulo', totalSessions: 'sesiones_totales',
  categoryId: 'categoria_id', treatmentId: 'tratamiento_id', type: 'tipo', unit: 'unidad', uploadedById: 'subido_por_id', usedAt: 'usado_el', usedSessions: 'sesiones_usadas',
  userEmail: 'correo_usuario', userId: 'usuario_id', username: 'nombre_usuario', validityDays: 'dias_vigencia', verifiedAt: 'verificado_el', waist: 'cintura',
  website: 'sitio_web', phone1: 'telefono1', phone2: 'telefono2', takenAt: 'tomada_el', assessedOn: 'valorada_el', measuredOn: 'medida_el', startDate: 'fecha_inicio', soldOn: 'vendida_el', paidAt: 'pagado_el', weekday: 'dia_semana', previousPhysiotherapistId: 'fisioterapeuta_anterior_id', changeReason: 'motivo_cambio', absence: 'es_ausencia', proposal: 'propuesta', weight: 'peso', whatsappTemplate: 'plantilla_whatsapp',
};

const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

export class NombresEnEspanol extends DefaultNamingStrategy implements NamingStrategyInterface {
  tableName(className: string, customName: string | undefined): string {
    const base = customName ?? snake(className);
    return TABLAS[base] ?? base;
  }
  columnName(propertyName: string, customName: string | undefined, embeddedPrefixes: string[]): string {
    const custom = customName ? (COLUMNAS[customName] ?? customName) : '';
    return super.columnName(COLUMNAS[propertyName] ?? propertyName, custom, embeddedPrefixes);
  }
}

const INVERSA: Record<string, string> = Object.fromEntries(Object.entries(COLUMNAS).map(([k, v]) => [v, k]));
/** Consultas SQL directas: devuelve las filas con los nombres de columna originales (camelCase) que usa la API. */
export function fromDb<T = any>(rows: T[]): T[] {
  return rows.map((r: any) => Object.fromEntries(Object.entries(r).map(([k, v]) => [INVERSA[k] ?? k, v]))) as T[];
}
