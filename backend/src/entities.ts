import {
  AfterLoad, Column, CreateDateColumn, DeleteDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, Unique, UpdateDateColumn,
} from 'typeorm';
import { Exclude } from 'class-transformer';

/** numeric(pg) -> number */
export const num = {
  to: (v: any) => v,
  from: (v: any) => (v === null || v === undefined ? v : parseFloat(v)),
};
const NUM = { type: 'numeric' as const, precision: 12, scale: 2, transformer: num };
const NUM_NULL = { ...NUM, nullable: true };

abstract class Base {
  @PrimaryGeneratedColumn('uuid') id: string;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updatedAt: Date;
}

/* ───────────── Seguridad ───────────── */

@Entity('roles')
export class Role extends Base {
  @Column({ unique: true }) name: string;
  @Column({ nullable: true }) description: string;
  /** { modulo: ['view','create','edit','delete','authorize'] } */
  @Column({ type: 'jsonb', default: () => "'{}'" }) permissions: Record<string, string[]>;
}

@Entity('users')
export class User extends Base {
  @Column({ unique: true }) email: string;
  /** Nombre de usuario opcional para iniciar sesión (alternativa al correo). Minúsculas, único. */
  @Column({ type: 'varchar', nullable: true, unique: true }) username: string | null;
  @Exclude() @Column({ select: false }) passwordHash: string;
  @Column() fullName: string;
  @Column({ nullable: true }) phone: string;
  @Column({ default: true }) active: boolean;
  @Column('uuid') roleId: string;
  @ManyToOne(() => Role, { eager: true }) @JoinColumn({ name: 'rol_id' }) role: Role;
  @Column({ type: 'timestamptz', nullable: true }) lastLoginAt: Date;
  /** Última actividad (se actualiza como máximo cada minuto desde el latido de presencia) */
  @Column({ type: 'timestamptz', nullable: true }) lastSeenAt: Date | null;
  /** Permisos particulares sobre los del rol: { modulo: { accion: true (conceder) | false (quitar) } } */
  @Column({ type: 'jsonb', nullable: true }) permissionOverrides: Record<string, Record<string, boolean>> | null;
  /** Intentos fallidos de inicio de sesión seguidos (al 5.º la cuenta se bloquea) y cuándo se bloqueó */
  @Column({ type: 'int', default: 0 }) failedAttempts: number;
  @Column({ type: 'timestamptz', nullable: true }) lockedAt: Date | null;
  /** Estado de la cuenta: active | blocked (bloqueado) | inactive (de baja). `active` es true solo si status = active */
  @Column({ type: 'varchar', length: 12, nullable: true }) status: string | null;
  /** Foto de perfil (WEBP en uploads/perfiles/usuarios) */
  @Column({ type: 'timestamptz', nullable: true }) photoAt: Date | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) photoFile: string | null;
  /** Solo cuentas con rol Paciente: la ficha del paciente a la que da acceso (portal). Única. */
  @Column({ type: 'uuid', nullable: true, unique: true }) patientId: string | null;
}

/** Códigos de recuperación de contraseña (se guarda solo el hash del código de 6 dígitos). */
@Entity('password_resets')
export class PasswordReset {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @Index() @Column('uuid') userId: string;
  @Column() codeHash: string;
  @Column({ type: 'timestamptz' }) expiresAt: Date;
  @Column({ type: 'int', default: 0 }) attempts: number;
  /** Se marca cuando el usuario ingresó correctamente el código */
  @Column({ type: 'timestamptz', nullable: true }) verifiedAt: Date | null;
  /** Se marca cuando la contraseña ya fue cambiada (el código no se puede reutilizar) */
  @Column({ type: 'timestamptz', nullable: true }) usedAt: Date | null;
}

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @Column({ type: 'uuid', nullable: true }) userId: string;
  @Column({ nullable: true }) userEmail: string;
  /** login | logout | login_failed | create | update | delete | view */
  @Column() action: string;
  @Column({ nullable: true }) entity: string;
  @Column({ nullable: true }) entityId: string;
  @Column({ type: 'jsonb', nullable: true }) detail: any;
  @Column({ nullable: true }) ip: string;
}

@Entity('physiotherapists')
export class Physiotherapist extends Base {
  @Column({ type: 'uuid', nullable: true }) userId: string;
  @ManyToOne(() => User, { nullable: true }) @JoinColumn({ name: 'usuario_id' }) user: User;
  @Column() fullName: string;
  @Column('text', { array: true, default: () => "'{}'" }) specialties: string[];
  @Column({ nullable: true }) license: string;
  @Column({ nullable: true }) phone: string;
  /** Fecha de la foto de perfil (null = sin foto); también invalida la caché de la imagen. */
  @Column({ type: 'timestamptz', nullable: true }) photoAt: Date | null;
  /** Ruta relativa dentro de uploads/ (perfiles/fisioterapeutas/…) */
  @Column({ type: 'varchar', nullable: true }) photoFile: string | null;
  /** Nota personal: su pasión por la profesión (la escribe el propio fisioterapeuta o el administrador) */
  @Column({ type: 'text', nullable: true }) bio: string | null;
  @Column({ default: true }) active: boolean;
  @DeleteDateColumn({ type: 'timestamptz' }) deletedAt: Date;
}

/* ───────────── Paciente (núcleo) ───────────── */

@Entity('patients')
export class Patient extends Base {
  @Column({ unique: true }) code: string;
  @Column() firstName: string;
  @Column() lastName: string;
  @Index() @Column({ nullable: true }) documentId: string;
  @Column({ type: 'date', nullable: true }) birthDate: string;
  @Column({ nullable: true }) gender: string;
  @Column({ nullable: true }) phone: string;
  @Column({ nullable: true }) email: string;
  @Column({ nullable: true }) address: string;
  @Column({ nullable: true }) occupation: string;
  @Column({ type: 'timestamptz', nullable: true }) photoAt: Date | null;
  /** Ruta relativa dentro de uploads/ (perfiles/pacientes/…) */
  @Column({ type: 'varchar', nullable: true }) photoFile: string | null;
  /** active | in_treatment | paused | inactive | blocked  (paused y blocked son manuales; el resto lo calcula el sistema) */
  @Column({ default: 'active' }) status: string;
  /** Motivo de la pausa o del bloqueo (manual) */
  @Column({ type: 'text', nullable: true }) statusReason: string | null;
  /** Fecha estimada de regreso (solo en pausa) */
  @Column({ type: 'date', nullable: true }) statusUntil: string | null;
  /** Desde cuándo tiene el estado manual actual (una cita creada después de esta fecha reactiva a un paciente en pausa) */
  @Column({ type: 'timestamptz', nullable: true }) statusSince: Date | null;
  @Column({ type: 'text', nullable: true }) generalNotes: string;
  @DeleteDateColumn({ type: 'timestamptz' }) deletedAt: Date;
}

@Entity('emergency_contacts')
export class EmergencyContact extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  @Column() name: string;
  @Column({ nullable: true }) relationship: string;
  @Column() phone: string;
  @Column({ nullable: true }) email: string;
}

@Entity('medical_records')
export class MedicalRecord extends Base {
  @Column('uuid', { unique: true }) patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  @Column({ type: 'text', nullable: true }) history: string;           // antecedentes médicos
  @Column({ type: 'text', nullable: true }) chronicConditions: string;
  @Column({ type: 'text', nullable: true }) surgeries: string;
  @Column({ type: 'text', nullable: true }) allergies: string;
  @Column({ type: 'text', nullable: true }) medications: string;
  @Column({ type: 'text', nullable: true }) contraindications: string;
  @Column({ nullable: true }) bloodType: string;
  @Column({ type: 'text', nullable: true }) observations: string;
  /** Antecedentes estructurados (pestañas Patológicos, Estilo de vida, Ginecológicos): { sections: { clave: { ans, items, text, note } }, observations }. Las columnas de texto de arriba se derivan de aquí. */
  @Column({ type: 'jsonb', nullable: true }) details: any;
}

/** Fotografías de evolución y documentos adjuntos */
@Entity('patient_files')
export class PatientFile extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  /** photo | document */
  @Column({ default: 'document' }) kind: string;
  /** before | during | after (solo fotos) */
  @Column({ type: 'varchar', nullable: true }) stage: string | null;
  @Column({ type: 'varchar', nullable: true }) bodyArea: string | null;
  @Column() title: string;
  @Column() originalName: string;
  @Column() storedName: string;
  @Column() mimeType: string;
  @Column({ type: 'int', default: 0 }) size: number;
  @Column({ type: 'date', default: () => 'CURRENT_DATE' }) takenAt: string;
  @Column({ type: 'uuid', nullable: true }) patientTreatmentId: string;
  /** Sesión en la que se tomó la foto (opcional) */
  @Index() @Column({ type: 'uuid', nullable: true }) sessionId: string | null;
  /** Consentimiento informado al que pertenece este archivo (PDF firmado o fotos de sus páginas) */
  @Index() @Column({ type: 'uuid', nullable: true }) consentId: string | null;
  @Column({ type: 'text', nullable: true }) notes: string;
  @Column({ type: 'uuid', nullable: true }) uploadedById: string;
}

/* ───────────── Valoración y medidas ───────────── */

@Entity('assessments')
export class Assessment extends Base {
  /** Código único de la valoración (VAL-0001) */
  @Column({ type: 'varchar', unique: true, nullable: true }) code: string | null;
  /** Cobro opcional de la valoración: recibo de pago con su pago (el monto vive en la nota, que solo ve quien tiene acceso a ventas) */
  @Column({ type: 'uuid', nullable: true }) saleNoteId: string | null;
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  @Column({ type: 'uuid', nullable: true }) physiotherapistId: string;
  @ManyToOne(() => Physiotherapist, { nullable: true }) @JoinColumn({ name: 'fisioterapeuta_id' }) physiotherapist: Physiotherapist;
  /** initial | periodic */
  @Column({ default: 'periodic' }) type: string;
  @Column({ type: 'date', default: () => 'CURRENT_DATE' }) assessedOn: string;
  @Column({ type: 'text', nullable: true }) diagnosis: string;      // diagnóstico estético
  @Column({ type: 'text', nullable: true }) goals: string;          // objetivos del paciente
  @Column({ type: 'text', nullable: true }) recommendations: string;
  @Column({ type: 'text', nullable: true }) results: string;        // seguimiento de resultados
  @Column({ type: 'date', nullable: true }) nextReviewDate: string;
  /** Datos estructurados del formulario de valoración (objetivo, signos vitales, medidas, evaluación por zona, fotos, plan) */
  @Column({ type: 'jsonb', nullable: true }) details: any;
}

/** Catálogo de medidas corporales que aparecen en la valoración (las administra el administrador) */
@Entity('body_measure_types')
export class BodyMeasureType extends Base {
  @Column({ unique: true }) name: string;
  @Column({ default: true }) active: boolean;
  @Column({ type: 'int', default: 0 }) position: number;
}

/** Opciones configurables del formulario de valoración: objetivos, zonas a evaluar, signos vitales, criterios de evaluación por zona y posiciones de foto */
@Entity('assessment_options')
export class AssessmentOption extends Base {
  /** objective · zone · vital · criterion · photo */
  @Column({ type: 'varchar', length: 20 }) kind: string;
  /** Clave estable con la que se guardan los datos (las predefinidas conservan la suya aunque se renombren) */
  @Column({ type: 'varchar', length: 40 }) key: string;
  @Column() name: string;
  @Column({ default: true }) active: boolean;
  @Column({ type: 'int', default: 0 }) position: number;
  /** Solo signos vitales: unidad (mmHg, lpm…) */
  @Column({ type: 'varchar', length: 12, nullable: true }) unit: string | null;
  /** Solo criterios: opciones de respuesta (además de «Sin evaluar») */
  @Column({ type: 'jsonb', default: () => "'[]'" }) options: string[];
}

@Entity('body_measurements')
export class BodyMeasurement extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  @Column({ type: 'date', default: () => 'CURRENT_DATE' }) measuredOn: string;
  @Column({ ...NUM_NULL }) weight: number;   // kg
  @Column({ ...NUM_NULL }) height: number;   // cm
  @Column({ ...NUM_NULL }) bmi: number;
  @Column({ ...NUM_NULL }) waist: number;    // cintura
  @Column({ ...NUM_NULL }) abdomen: number;
  @Column({ ...NUM_NULL }) hip: number;      // cadera
  @Column({ ...NUM_NULL }) arms: number;
  @Column({ ...NUM_NULL }) legs: number;
  /** otras medidas configurables: { "Muslo": 54.5 } */
  @Column({ type: 'jsonb', default: () => "'{}'" }) extra: Record<string, number>;
  @Column({ type: 'text', nullable: true }) notes: string;
  /** Compra (nota de venta = «ID 00X») a la que pertenece esta medición; null = historial anterior sin asignar */
  @Index() @Column({ type: 'uuid', nullable: true }) saleNoteId: string | null;
  /** Sesión en la que se tomó el control (null si viene de una valoración o se cargó a mano) */
  @Column({ type: 'uuid', nullable: true }) sessionId: string | null;
  /** measure = medición suelta · control = tomado en una sesión */
  @Column({ type: 'varchar', length: 20, default: 'measure' }) kind: string;
  /** Fotos del control: { clave: id de archivo del paciente } */
  @Column({ type: 'jsonb', default: () => "'{}'" }) photos: Record<string, string>;
}

/* ───────────── Catálogo ───────────── */

@Entity('treatment_categories')
export class TreatmentCategory extends Base {
  @Column({ type: 'varchar', unique: true, nullable: true }) code: string | null;
  @Column({ unique: true }) name: string;
  @Column({ type: 'text', nullable: true }) description: string;
  @Column({ default: true }) active: boolean;
}

@Entity('product_categories')
export class ProductCategory extends Base {
  @Column({ type: 'varchar', unique: true, nullable: true }) code: string | null;
  @Column({ unique: true }) name: string;
  @Column({ type: 'text', nullable: true }) description: string;
  @Column({ default: true }) active: boolean;
}

@Entity('treatments')
export class Treatment extends Base {
  @Column({ type: 'uuid', nullable: true }) categoryId: string | null;
  @ManyToOne(() => TreatmentCategory, { nullable: true, onDelete: 'SET NULL' }) @JoinColumn({ name: 'categoria_id' }) category: TreatmentCategory | null;
  @Column({ type: 'varchar', unique: true, nullable: true }) code: string | null;
  @Column({ unique: true }) name: string;
  @Column({ type: 'text', nullable: true }) description: string;
  @Column({ type: 'int', default: 45 }) durationMinutes: number;
  /** Ya no se usa en el catálogo: las sesiones se manejan en los paquetes (siempre 1). */
  @Column({ type: 'int', default: 1 }) sessions: number;
  /** Precio unitario: lo que cuesta UNA sesión de este tratamiento. */
  @Column({ type: 'numeric', precision: 14, scale: 4, transformer: num, default: 0 }) price: number;
  @Column({ type: 'text', nullable: true }) indications: string;
  @Column({ type: 'text', nullable: true }) contraindications: string;
  /** Beneficios del tratamiento (lista corta que se muestra en la tarjeta del catálogo) */
  @Column({ type: 'jsonb', default: () => "'[]'" }) benefits: string[];
  @Column({ type: 'timestamptz', nullable: true }) photoAt: Date | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) photoFile: string | null;
  /** Productos que se suelen usar en este tratamiento: [{productId, quantity}]. La fisioterapeuta los marca al registrar la sesión. */
  @Column({ type: 'jsonb', default: () => "'[]'" }) suggestedProducts: { productId: string; quantity: number }[];
  @Column({ default: true }) active: boolean;
  @DeleteDateColumn({ type: 'timestamptz' }) deletedAt: Date;
}

@Entity('treatment_packages')
export class TreatmentPackage extends Base {
  @Column({ type: 'varchar', unique: true, nullable: true }) code: string | null;
  @Column({ unique: true }) name: string;
  @Column({ type: 'text', nullable: true }) description: string;
  /** [{ treatmentId, sessions }] */
  @Column({ type: 'jsonb', default: () => "'[]'" }) items: { treatmentId: string; sessions: number }[];
  /** false = predefinido (lo crea la administración y se vende a cualquiera) · true = personalizado (armado para un paciente) */
  @Column({ default: false }) custom: boolean;
  /** Imagen de portada del paquete (opcional) */
  @Column({ type: 'timestamptz', nullable: true }) photoAt: Date | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) photoFile: string | null;
  @Column({ type: 'uuid', nullable: true }) patientId: string | null;
  @ManyToOne(() => Patient, { nullable: true, onDelete: 'SET NULL' }) @JoinColumn({ name: 'paciente_id' }) patient: Patient | null;
  @Column({ ...NUM, default: 0 }) price: number;
  @Column({ type: 'int', default: 90 }) validityDays: number;
  @Column({ default: true }) active: boolean;
  @DeleteDateColumn({ type: 'timestamptz' }) deletedAt: Date;
}

@Entity('promotions')
export class Promotion extends Base {
  @Column({ type: 'varchar', unique: true, nullable: true }) code: string | null;
  @Column() name: string;
  @Column({ type: 'text', nullable: true }) description: string;
  /** Solo para promociones de tipo porcentaje (se mantiene sincronizado con promoValue). */
  @Column({ ...NUM, default: 0 }) discountPercent: number;
  /** percent = descuento porcentual · amount = monto fijo · two_for_one = 2x1 en sesiones de un tratamiento */
  @Column({ type: 'varchar', length: 20, default: 'percent' }) promoType: string;
  /** percent: % (1–100) · amount: monto en moneda · two_for_one: no se usa */
  @Column({ ...NUM, default: 0 }) promoValue: number;
  @Column({ default: true }) appliesTreatments: boolean;
  @Column({ default: true }) appliesPackages: boolean;
  /** Tratamientos / paquetes a los que aplica. Lista vacía = todos. */
  @Column({ type: 'jsonb', default: () => "'[]'" }) treatmentIds: string[];
  @Column({ type: 'jsonb', default: () => "'[]'" }) packageIds: string[];
  @Column({ type: 'timestamptz', nullable: true }) photoAt: Date | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) photoFile: string | null;
  @Column({ type: 'date', nullable: true }) startsOn: string;
  @Column({ type: 'date', nullable: true }) endsOn: string;
  @Column({ default: true }) active: boolean;
}

@Entity('informed_consents')
export class InformedConsent extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  @Column({ type: 'uuid', nullable: true }) treatmentId: string;
  @ManyToOne(() => Treatment, { nullable: true }) @JoinColumn({ name: 'tratamiento_id' }) treatment: Treatment;
  @Column() title: string;
  /** pending | signed | revoked */
  @Column({ default: 'pending' }) status: string;
  @Column({ type: 'timestamptz', nullable: true }) signedAt: Date;
  @Column({ type: 'uuid', nullable: true }) documentFileId: string;
  /** Compra a la que corresponde: id del recibo de pago, o «pt:<id>» si la compra no tiene nota */
  @Index() @Column({ type: 'varchar', nullable: true }) purchaseKey: string | null;
  @Column({ type: 'text', nullable: true }) notes: string;
}

/* ───────────── Tratamientos y sesiones del paciente ───────────── */

@Entity('patient_treatments')
export class PatientTreatment extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  @Column('uuid') treatmentId: string;
  @ManyToOne(() => Treatment) @JoinColumn({ name: 'tratamiento_id' }) treatment: Treatment;
  @Column({ type: 'uuid', nullable: true }) packageId: string;
  @ManyToOne(() => TreatmentPackage, { nullable: true }) @JoinColumn({ name: 'paquete_id' }) package: TreatmentPackage;
  /** Cuándo el administrador marcó como «visto» el aviso de sesiones agotadas (deja de aparecer en alertas) */
  @Column({ type: 'timestamptz', nullable: true, name: 'aviso_agotado_visto_el' }) exhaustedSeenAt: Date | null;
  @Column({ type: 'uuid', nullable: true }) promotionId: string;
  @ManyToOne(() => Promotion, { nullable: true }) @JoinColumn({ name: 'promocion_id' }) promotion: Promotion;
  /** Recibo de pago (operación) con la que se compró: une el pago con el seguimiento de sesiones */
  @Index() @Column({ type: 'uuid', nullable: true }) saleNoteId: string | null;
  @Column({ type: 'int' }) totalSessions: number;
  @Column({ type: 'int', default: 0 }) usedSessions: number;
  /** active | in_progress | suspended | finished */
  @Column({ default: 'active' }) status: string;
  @Column({ type: 'date', default: () => 'CURRENT_DATE' }) startDate: string;
  @Column({ type: 'date', nullable: true }) expiresAt: string;
  @Column({ ...NUM_NULL }) price: number;
  @Column({ type: 'text', nullable: true }) notes: string;
}

@Entity('appointments')
export class Appointment extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  @Column({ type: 'uuid', nullable: true }) treatmentId: string;
  @ManyToOne(() => Treatment, { nullable: true }) @JoinColumn({ name: 'tratamiento_id' }) treatment: Treatment;
  @Column({ type: 'uuid', nullable: true }) patientTreatmentId: string;
  /** Cita con varios tratamientos: [{id, name, minutes}] en el orden elegido (treatmentId = el primero). null = un solo tratamiento */
  @Column({ type: 'jsonb', nullable: true }) services: { id: string; name: string; minutes: number; ptId?: string }[] | null;
  @Column('uuid') physiotherapistId: string;
  @ManyToOne(() => Physiotherapist) @JoinColumn({ name: 'fisioterapeuta_id' }) physiotherapist: Physiotherapist;
  @Index() @Column({ type: 'timestamptz' }) startsAt: Date;
  @Column({ type: 'timestamptz' }) endsAt: Date;
  /** scheduled | confirmed | attended | no_show | cancelled */
  @Column({ default: 'scheduled' }) status: string;
  @Column({ type: 'int', default: 0 }) rescheduleCount: number;
  /** Fechas anteriores de la cita (cada reprogramación): [{ from, to, at, cause?, physio?, toPhysio? }]: physio = quién la tenía en la fecha anterior, toPhysio = quién la tiene en la nueva; cause='absence' si la originó el spa */
  @Column({ type: 'jsonb', default: () => "'[]'" }) rescheduleHistory: { from: string; to: string; at: string; cause?: string; physio?: string; toPhysio?: string }[];
  @Column({ type: 'text', nullable: true }) cancelReason: string;
  @Column({ type: 'text', nullable: true }) notes: string;
  /** Si se cambió de fisioterapeuta (p. ej. por una ausencia): quién la tenía antes y por qué */
  @Column({ type: 'uuid', nullable: true }) previousPhysiotherapistId: string | null;
  @Column({ type: 'text', nullable: true }) changeReason: string | null;
  /** Otro horario propuesto al paciente (por una ausencia): se reserva 6 h mientras se espera su respuesta */
  @Column({ type: 'jsonb', nullable: true }) proposal: { physiotherapistId: string; startsAt: string; endsAt: string; createdAt: string } | null;
}

@Entity('sessions')
export class Session extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  @Column({ type: 'uuid', nullable: true }) patientTreatmentId: string;
  @ManyToOne(() => PatientTreatment, { nullable: true }) @JoinColumn({ name: 'tratamiento_paciente_id' }) patientTreatment: PatientTreatment;
  @Column('uuid') treatmentId: string;
  @ManyToOne(() => Treatment) @JoinColumn({ name: 'tratamiento_id' }) treatment: Treatment;
  /** trazabilidad: quién atendió */
  @Column('uuid') physiotherapistId: string;
  @ManyToOne(() => Physiotherapist) @JoinColumn({ name: 'fisioterapeuta_id' }) physiotherapist: Physiotherapist;
  @Column({ type: 'uuid', nullable: true }) appointmentId: string;
  @Index() @Column({ type: 'timestamptz' }) sessionAt: Date;
  @Column({ type: 'int', nullable: true }) sessionNumber: number;
  @Column({ type: 'text', nullable: true }) observations: string;
  @Column({ type: 'text', nullable: true }) recommendations: string;
  @Column({ type: 'text', nullable: true }) evolution: string;
  /** Procedimiento realizado: zonas tratadas y técnica / parámetros utilizados */
  @Column({ type: 'varchar', length: 300, nullable: true }) zones: string | null;
  @Column({ type: 'text', nullable: true }) technique: string | null;
  /** Verificaciones que el profesional declara antes de atender */
  @Column({ default: false }) consentChecked: boolean;
  @Column({ default: false }) healthChecked: boolean;
  @OneToMany(() => SessionProduct, (sp) => sp.session) products: SessionProduct[];
}

/* ───────────── Inventario ───────────── */

@Entity('products')
export class Product extends Base {
  @Column() name: string;
  /** Código automático (PRD-0001); no se puede editar */
  @Column({ type: 'varchar', nullable: true, unique: true }) code: string | null;
  @Column({ default: 'unidad' }) unit: string;
  @Column({ ...NUM, default: 0 }) minStock: number;
  @Column({ ...NUM, default: 0 }) currentStock: number;
  /** Cuántos lotes se han creado para este producto (nunca baja): da el número del siguiente lote PRD-0001-L{n} */
  @Column({ type: 'int', default: 0 }) lotCounter: number;
  /** Categoría de la lista (Cremas, Ampollas, Aceites…) */
  @ManyToOne(() => ProductCategory, { nullable: true, onDelete: 'SET NULL' }) @JoinColumn({ name: 'categoria_id' }) category: ProductCategory | null;
  @Column({ type: 'uuid', nullable: true }) categoryId: string | null;
  /** Antiguo texto libre de categoría: solo se usa para migrar productos anteriores a la lista */
  @Column({ name: 'categoria', type: 'varchar', nullable: true, select: false }) legacyCategory: string | null;
  /** Se usa en las sesiones (insumo del profesional). Si es false, el producto solo se vende. */
  /** Creado por la fisioterapeuta durante una sesión y aún sin completar (stock, lote, categoría): no descuenta inventario */
  @Column({ default: false }) pendingReview: boolean;
  /** 'partial' = consumo parcial (crema, aceite, gel: en la sesión solo se marca); 'unit' = por unidad (parche, ampolla, aguja: se indica cuántas). Vacío = se deduce de la unidad. */
  @Column({ type: 'varchar', nullable: true }) usageMode: 'partial' | 'unit' | null;
  /** Aviso de la fisioterapeuta: el envase se está agotando (alerta para el administrador hasta que se registre la reposición) */
  @Column({ type: 'timestamptz', nullable: true }) runningLowAt: Date | null;
  @Column({ type: 'varchar', nullable: true }) runningLowBy: string | null;
  @Column({ default: true }) sessionUse: boolean;
  /** Producto a la venta para el paciente (se agrega al recibo de pago y descuenta stock) */
  @Column({ default: false }) forSale: boolean;
  @Column({ ...NUM_NULL }) salePrice: number | null;
  @Column({ type: 'timestamptz', nullable: true }) photoAt: Date | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) photoFile: string | null;
  @Column({ default: true }) active: boolean;
  @DeleteDateColumn({ type: 'timestamptz' }) deletedAt: Date;
  @OneToMany(() => ProductBatch, (b) => b.product) batches: ProductBatch[];
}

@Entity('product_batches')
@Unique(['productId', 'lotCode'])
export class ProductBatch extends Base {
  @Column('uuid') productId: string;
  @ManyToOne(() => Product, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'producto_id' }) product: Product;
  /** Código automático: código del producto + número de lote (PRD-0001-L1) */
  @Column() lotCode: string;
  /** Proveedor del primer ingreso del lote (texto libre, p. ej. «Nivea») */
  @Column({ type: 'varchar', length: 80, nullable: true }) supplier: string | null;
  /** Fecha en que el lote ingresó al inventario */
  @Column({ type: 'date', nullable: true }) receivedAt: string | null;
  @Column({ type: 'date', nullable: true }) expiresAt: string;
  @Column({ ...NUM, default: 0 }) quantity: number;
  /** Costo de compra por unidad (Bs). Nulo en lotes anteriores sin precio. Al sumar unidades a un lote con otro precio se promedia. */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, transformer: { to: (v: any) => v, from: (v: any) => (v == null ? null : Number(v)) } }) unitCost: number | null;
}

@Entity('stock_movements')
export class StockMovement extends Base {
  @Index() @Column('uuid') productId: string;
  @ManyToOne(() => Product, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'producto_id' }) product: Product;
  @Column({ type: 'uuid', nullable: true }) batchId: string;
  @ManyToOne(() => ProductBatch, { nullable: true, onDelete: 'SET NULL' }) @JoinColumn({ name: 'lote_id' }) batch: ProductBatch;
  /** in | out | adjust */
  @Column() type: string;
  @Column({ ...NUM }) quantity: number;
  @Column({ type: 'text', nullable: true }) reason: string;
  @Column({ type: 'uuid', nullable: true }) sessionId: string;
  /** venta a paciente que originó la salida */
  @Column({ type: 'uuid', nullable: true }) saleNoteId: string | null;
  @Column({ type: 'uuid', nullable: true }) userId: string;
  /** Proveedor de este ingreso (solo en entradas; texto libre) */
  @Column({ type: 'varchar', length: 80, nullable: true }) supplier: string | null;
  /** Costo por unidad: en entradas lo que costó comprar; en salidas el costo del lote en ese momento */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, transformer: { to: (v: any) => v, from: (v: any) => (v == null ? null : Number(v)) } }) unitCost: number | null;
}

@Entity('session_products')
export class SessionProduct extends Base {
  @Column('uuid') sessionId: string;
  @ManyToOne(() => Session, (s) => s.products, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'sesion_id' }) session: Session;
  @Column('uuid') productId: string;
  @ManyToOne(() => Product) @JoinColumn({ name: 'producto_id' }) product: Product;
  @Column({ type: 'uuid', nullable: true }) batchId: string;
  @ManyToOne(() => ProductBatch, { nullable: true, onDelete: 'SET NULL' }) @JoinColumn({ name: 'lote_id' }) batch: ProductBatch | null;
  @Column({ ...NUM }) quantity: number;
  /** Para qué se usó en esta sesión (opcional) */
  @Column({ type: 'varchar', length: 300, nullable: true }) notes: string | null;
}

/* ───────────── Recibos de pago y cobros (sin facturación fiscal) ───────────── */

@Entity('sale_notes')
export class SaleNote extends Base {
  @Column({ unique: true }) number: string;
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  @Column({ type: 'date', default: () => 'CURRENT_DATE' }) soldOn: string;
  @Column() concept: string;
  /** [{ description, quantity, unitPrice }] */
  @Column({ type: 'jsonb', default: () => "'[]'" }) items: { description: string; quantity: number; unitPrice: number }[];
  @Column({ ...NUM, default: 0 }) subtotal: number;
  @Column({ ...NUM, default: 0 }) discount: number;
  @Column({ ...NUM, default: 0 }) total: number;
  @Column({ ...NUM, default: 0 }) paid: number;
  @Column({ ...NUM, default: 0 }) balance: number;
  /** pending | partial | paid | cancelled */
  @Column({ default: 'pending' }) status: string;
  @Column({ type: 'text', nullable: true }) notes: string;
  @Column({ type: 'text', nullable: true }) cancelReason: string;
  @Column({ type: 'uuid', nullable: true }) createdById: string;
  @OneToMany(() => Payment, (p) => p.saleNote) payments: Payment[];
}

@Entity('payments')
export class Payment extends Base {
  @Index() @Column('uuid') saleNoteId: string;
  @ManyToOne(() => SaleNote, (s) => s.payments, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'nota_venta_id' }) saleNote: SaleNote;
  @Column({ ...NUM }) amount: number;
  /** cash | card | transfer | qr | other */
  @Column({ default: 'cash' }) method: string;
  /** advance | partial | full */
  @Column({ default: 'partial' }) type: string;
  @Column({ nullable: true }) reference: string;
  /** N.º de recibo (la parte numérica del código RP-######); varios pagos de un mismo cobro comparten número */
  @Index() @Column({ type: 'int', nullable: true }) receiptNumber: number | null;
  /** Recibo al que pertenece este pago (un cobro puede traer el abono a un paquete y la venta de un producto) */
  @Index() @Column({ type: 'uuid', nullable: true }) receiptId: string | null;
  @Index() @Column({ type: 'timestamptz', default: () => 'now()' }) paidAt: Date;
  @Column({ type: 'uuid', nullable: true }) receivedById: string;
}

/** Recibo de pago: se emite uno por cada cobro. Sus líneas son los pagos (Payment) que comparten receiptId:
 *  el abono a un paquete (nota de la compra) y/o la venta de un producto. */
@Entity('receipts')
export class Receipt extends Base {
  /** RP-000012 */
  @Column({ unique: true }) number: string;
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient) @JoinColumn({ name: 'paciente_id' }) patient: Patient;
  /** Sesión a la que corresponde el cobro (opcional) */
  @Column({ type: 'uuid', nullable: true }) sessionId: string | null;
  @Index() @Column({ type: 'timestamptz', default: () => 'now()' }) paidAt: Date;
  /** Total cobrado por todos los conceptos */
  @Column({ ...NUM, default: 0 }) total: number;
  @Column({ type: 'uuid', nullable: true }) receivedById: string;
  @Column({ type: 'text', nullable: true }) notes: string;
}

/* ───────────── Contabilidad: egresos del spa ───────────── */

@Entity('expenses')
export class Expense extends Base {
  /** N.º de recibo / comprobante interno (correlativo) */
  @Index() @Column({ type: 'int', nullable: true }) receiptNumber: number | null;
  @Index() @Column({ type: 'date', default: () => 'CURRENT_DATE' }) spentOn: string;
  @Column() concept: string;
  /** Insumos, Servicio básico, Alquiler, Sueldos… (texto libre con sugerencias) */
  @Column({ default: 'Otros' }) category: string;
  @Column({ type: 'varchar', nullable: true }) supplier: string | null;
  /** cash | qr | transfer | card | other */
  @Column({ default: 'cash' }) method: string;
  @Column({ ...NUM, default: 0 }) total: number;
  /** Lo que ya se pagó (lo que realmente salió de caja) */
  @Column({ ...NUM, default: 0 }) paid: number;
  @Column({ ...NUM, default: 0 }) balance: number;
  @Column({ type: 'text', nullable: true }) notes: string;
  @Column({ type: 'uuid', nullable: true }) createdById: string;
}

/* ───────────── Empresa (identidad, textos y fondos del login) ───────────── */

/** Una sola fila. Las imágenes se guardan como WEBP en uploads/empresa; aquí solo se marca si existen. */
@Entity('company')
export class Company extends Base {
  @Column({ default: 'SPA' }) name: string;
  @Column({ nullable: true }) legalName: string;
  @Column({ nullable: true }) taxId: string;
  @Column({ nullable: true }) activity: string;
  @Column({ nullable: true }) phone1: string;
  @Column({ nullable: true }) phone2: string;
  @Column({ nullable: true }) email: string;
  @Column({ nullable: true }) address: string;
  @Column({ nullable: true }) website: string;
  @Column({ default: 'BOB' }) currency: string;
  /** Subtítulo bajo el nombre (menú y login) */
  @Column({ default: 'Gestión integral' }) subtitle: string;
  /** Texto pequeño sobre el eslogan en la portada del login */
  @Column({ default: 'Tu bienestar, nuestra pasión' }) loginEyebrow: string;
  /** Eslogan de la portada (cada línea = un renglón; lo que sigue a la primera coma se resalta) */
  @Column({ type: 'text', default: 'Cuidar de cada paciente,\ncomienza con una mejor organización.' }) tagline: string;
  /** Título de la tarjeta de acceso (las dos últimas palabras se resaltan) */
  @Column({ default: 'Ingresa a tu espacio' }) loginTitle: string;
  @Column({ type: 'text', nullable: true }) shortDescription: string;
  /** WhatsApp de la empresa (cuenta que debe estar abierta en WhatsApp Desktop para escribir a los pacientes) */
  @Column({ type: 'varchar', nullable: true }) whatsapp: string | null;
  /** Prefijo de país para armar los números de los pacientes (Bolivia = 591) */
  @Column({ default: '591' }) countryCode: string;
  /** Plantilla del mensaje. Variables: {nombre} {apellido} {nombre_completo} {empresa} */
  @Column({ type: 'text', nullable: true }) whatsappTemplate: string | null;
  @Column({ type: 'text', nullable: true }) reminderTemplate: string | null;
  /** Mensaje de confirmación que se ofrece enviar por WhatsApp al crear una cita */
  @Column({ type: 'text', nullable: true }) confirmTemplate: string | null;
  @Column({ default: false }) hasLogo: boolean;
  @Column({ default: false }) hasLoginBg: boolean;
  @Column({ default: false }) hasPanelBg: boolean;
  /** Rutas relativas dentro de uploads/empresa/ */
  @Column({ type: 'varchar', nullable: true }) logoFile: string | null;
  @Column({ type: 'varchar', nullable: true }) loginBgFile: string | null;
  @Column({ type: 'varchar', nullable: true }) panelBgFile: string | null;
  /** Se incrementa al cambiar una imagen (evita que el navegador muestre la anterior) */
  @Column({ type: 'int', default: 1 }) assetsVersion: number;
}

/* ───────────── Disponibilidad del personal ───────────── */

/** Horario habitual semanal: un tramo por fila (weekday: 0=domingo … 6=sábado). breakReason = motivo de la pausa anterior. */
@Entity('staff_schedules')
export class StaffSchedule extends Base {
  @Index() @Column('uuid') physiotherapistId: string;
  @ManyToOne(() => Physiotherapist, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'fisioterapeuta_id' }) physiotherapist: Physiotherapist;
  @Column({ type: 'int' }) weekday: number;
  @Column({ length: 5 }) startTime: string;
  @Column({ length: 5 }) endTime: string;
  @Column({ type: 'varchar', nullable: true }) breakReason: string | null;
  /** work = Disponible · free = Hora libre (pausa planificada). Sin fila = No disponible. */
  @Column({ type: 'varchar', length: 10, default: 'work' }) kind: string;
  @Column({ default: true }) active: boolean;
}

/** Horario extra autorizado para una fecha concreta (fuera del habitual). */
@Entity('staff_extra_hours')
export class StaffExtraHours extends Base {
  @Index() @Column('uuid') physiotherapistId: string;
  @ManyToOne(() => Physiotherapist, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'fisioterapeuta_id' }) physiotherapist: Physiotherapist;
  @Column({ type: 'date' }) date: string;
  @Column({ length: 5 }) startTime: string;
  @Column({ length: 5 }) endTime: string;
  @Column({ type: 'varchar', nullable: true }) reason: string | null;
  @Column({ default: 'authorized' }) status: string; // authorized | cancelled
}

/** Permiso / ausencia: bloquea nuevas reservas en ese periodo. */
@Entity('staff_permissions')
export class StaffPermission extends Base {
  @Index() @Column('uuid') physiotherapistId: string;
  @ManyToOne(() => Physiotherapist, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'fisioterapeuta_id' }) physiotherapist: Physiotherapist;
  @Column({ type: 'timestamptz' }) startsAt: Date;
  @Column({ type: 'timestamptz' }) endsAt: Date;
  @Column({ type: 'varchar', nullable: true }) reason: string | null;
  @Column({ default: true }) active: boolean;
  /** true = ausencia de día completo registrada por recepción/administración (con lista de citas afectadas) */
  @Column({ default: false }) absence: boolean;
}

/** Horario de atención general del spa (una sola fila): semana habitual, excepciones por fecha y feriados. */
@Entity('business_hours')
export class BusinessHours extends Base {
  @Column({ type: 'int', default: 30 }) intervalMinutes: number;
  /** [{ weekday: 0-6 (0=domingo), start: 'HH:mm', end: 'HH:mm' }] */
  @Column({ type: 'jsonb', default: () => "'[]'" }) weekly: { weekday: number; start: string; end: string }[];
  /** [{ date: 'YYYY-MM-DD', type: 'closed'|'special', reason?: string, ranges: [{ start, end }] }] */
  @Column({ type: 'jsonb', default: () => "'[]'" }) exceptions: { date: string; type: 'closed' | 'special'; reason?: string; ranges: { start: string; end: string }[] }[];
  /** [{ type: 'fixed', name, month, day } | { type: 'special', name, date }] */
  @Column({ type: 'jsonb', default: () => "'[]'" }) holidays: { type: 'fixed' | 'special'; name: string; month?: number; day?: number; date?: string }[];
}

export const ALL_ENTITIES = [
  Role, User, AuditLog, Physiotherapist, Patient, EmergencyContact, MedicalRecord, InformedConsent, PatientFile,
  Assessment, BodyMeasurement, BodyMeasureType, AssessmentOption, TreatmentCategory, ProductCategory, Treatment, TreatmentPackage, Promotion, PatientTreatment, Appointment, Session,
  Product, ProductBatch, StockMovement, SessionProduct, SaleNote, Payment, Receipt, Expense, Company, PasswordReset,
  StaffSchedule, StaffExtraHours, StaffPermission, BusinessHours,
];
