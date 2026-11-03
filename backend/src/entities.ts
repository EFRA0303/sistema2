import {
  Column, CreateDateColumn, DeleteDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany,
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
  @Exclude() @Column({ select: false }) passwordHash: string;
  @Column() fullName: string;
  @Column({ nullable: true }) phone: string;
  @Column({ default: true }) active: boolean;
  @Column('uuid') roleId: string;
  @ManyToOne(() => Role, { eager: true }) @JoinColumn({ name: 'roleId' }) role: Role;
  @Column({ type: 'timestamptz', nullable: true }) lastLoginAt: Date;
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
  @ManyToOne(() => User, { nullable: true }) @JoinColumn({ name: 'userId' }) user: User;
  @Column() fullName: string;
  @Column('text', { array: true, default: () => "'{}'" }) specialties: string[];
  @Column({ nullable: true }) license: string;
  @Column({ nullable: true }) phone: string;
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
  /** active | followup | inactive | discharged */
  @Column({ default: 'active' }) status: string;
  @Column({ type: 'text', nullable: true }) generalNotes: string;
  @DeleteDateColumn({ type: 'timestamptz' }) deletedAt: Date;
}

@Entity('emergency_contacts')
export class EmergencyContact extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'patientId' }) patient: Patient;
  @Column() name: string;
  @Column({ nullable: true }) relationship: string;
  @Column() phone: string;
  @Column({ nullable: true }) email: string;
}

@Entity('medical_records')
export class MedicalRecord extends Base {
  @Column('uuid', { unique: true }) patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'patientId' }) patient: Patient;
  @Column({ type: 'text', nullable: true }) history: string;           // antecedentes médicos
  @Column({ type: 'text', nullable: true }) chronicConditions: string;
  @Column({ type: 'text', nullable: true }) surgeries: string;
  @Column({ type: 'text', nullable: true }) allergies: string;
  @Column({ type: 'text', nullable: true }) medications: string;
  @Column({ type: 'text', nullable: true }) contraindications: string;
  @Column({ nullable: true }) bloodType: string;
  @Column({ type: 'text', nullable: true }) observations: string;
}

/** Fotografías de evolución y documentos adjuntos */
@Entity('patient_files')
export class PatientFile extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'patientId' }) patient: Patient;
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
  @Column({ type: 'text', nullable: true }) notes: string;
  @Column({ type: 'uuid', nullable: true }) uploadedById: string;
}

/* ───────────── Valoración y medidas ───────────── */

@Entity('assessments')
export class Assessment extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'patientId' }) patient: Patient;
  @Column({ type: 'uuid', nullable: true }) physiotherapistId: string;
  @ManyToOne(() => Physiotherapist, { nullable: true }) @JoinColumn({ name: 'physiotherapistId' }) physiotherapist: Physiotherapist;
  /** initial | periodic */
  @Column({ default: 'periodic' }) type: string;
  @Column({ type: 'date', default: () => 'CURRENT_DATE' }) assessedOn: string;
  @Column({ type: 'text', nullable: true }) diagnosis: string;      // diagnóstico estético
  @Column({ type: 'text', nullable: true }) goals: string;          // objetivos del paciente
  @Column({ type: 'text', nullable: true }) recommendations: string;
  @Column({ type: 'text', nullable: true }) results: string;        // seguimiento de resultados
  @Column({ type: 'date', nullable: true }) nextReviewDate: string;
}

@Entity('body_measurements')
export class BodyMeasurement extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'patientId' }) patient: Patient;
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
}

/* ───────────── Catálogo ───────────── */

@Entity('treatments')
export class Treatment extends Base {
  @Column({ unique: true }) name: string;
  @Column({ type: 'text', nullable: true }) description: string;
  @Column({ type: 'int', default: 45 }) durationMinutes: number;
  @Column({ type: 'int', default: 10 }) sessions: number;       // sesiones recomendadas
  @Column({ ...NUM, default: 0 }) price: number;                 // precio por sesión
  @Column({ type: 'text', nullable: true }) indications: string;
  @Column({ type: 'text', nullable: true }) contraindications: string;
  @Column({ default: true }) active: boolean;
  @DeleteDateColumn({ type: 'timestamptz' }) deletedAt: Date;
}

@Entity('treatment_packages')
export class TreatmentPackage extends Base {
  @Column({ unique: true }) name: string;
  @Column({ type: 'text', nullable: true }) description: string;
  /** [{ treatmentId, sessions }] */
  @Column({ type: 'jsonb', default: () => "'[]'" }) items: { treatmentId: string; sessions: number }[];
  @Column({ ...NUM, default: 0 }) price: number;
  @Column({ type: 'int', default: 90 }) validityDays: number;
  @Column({ default: true }) active: boolean;
  @DeleteDateColumn({ type: 'timestamptz' }) deletedAt: Date;
}

@Entity('promotions')
export class Promotion extends Base {
  @Column() name: string;
  @Column({ type: 'text', nullable: true }) description: string;
  @Column({ ...NUM, default: 0 }) discountPercent: number;
  @Column({ type: 'date', nullable: true }) startsOn: string;
  @Column({ type: 'date', nullable: true }) endsOn: string;
  @Column({ default: true }) active: boolean;
}

@Entity('informed_consents')
export class InformedConsent extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'patientId' }) patient: Patient;
  @Column({ type: 'uuid', nullable: true }) treatmentId: string;
  @ManyToOne(() => Treatment, { nullable: true }) @JoinColumn({ name: 'treatmentId' }) treatment: Treatment;
  @Column() title: string;
  /** pending | signed | revoked */
  @Column({ default: 'pending' }) status: string;
  @Column({ type: 'timestamptz', nullable: true }) signedAt: Date;
  @Column({ type: 'uuid', nullable: true }) documentFileId: string;
  @Column({ type: 'text', nullable: true }) notes: string;
}

/* ───────────── Tratamientos y sesiones del paciente ───────────── */

@Entity('patient_treatments')
export class PatientTreatment extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'patientId' }) patient: Patient;
  @Column('uuid') treatmentId: string;
  @ManyToOne(() => Treatment) @JoinColumn({ name: 'treatmentId' }) treatment: Treatment;
  @Column({ type: 'uuid', nullable: true }) packageId: string;
  @ManyToOne(() => TreatmentPackage, { nullable: true }) @JoinColumn({ name: 'packageId' }) package: TreatmentPackage;
  @Column({ type: 'uuid', nullable: true }) promotionId: string;
  @ManyToOne(() => Promotion, { nullable: true }) @JoinColumn({ name: 'promotionId' }) promotion: Promotion;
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
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'patientId' }) patient: Patient;
  @Column({ type: 'uuid', nullable: true }) treatmentId: string;
  @ManyToOne(() => Treatment, { nullable: true }) @JoinColumn({ name: 'treatmentId' }) treatment: Treatment;
  @Column({ type: 'uuid', nullable: true }) patientTreatmentId: string;
  @Column('uuid') physiotherapistId: string;
  @ManyToOne(() => Physiotherapist) @JoinColumn({ name: 'physiotherapistId' }) physiotherapist: Physiotherapist;
  @Index() @Column({ type: 'timestamptz' }) startsAt: Date;
  @Column({ type: 'timestamptz' }) endsAt: Date;
  /** scheduled | confirmed | attended | no_show | cancelled */
  @Column({ default: 'scheduled' }) status: string;
  @Column({ type: 'int', default: 0 }) rescheduleCount: number;
  @Column({ type: 'text', nullable: true }) cancelReason: string;
  @Column({ type: 'text', nullable: true }) notes: string;
}

@Entity('sessions')
export class Session extends Base {
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'patientId' }) patient: Patient;
  @Column({ type: 'uuid', nullable: true }) patientTreatmentId: string;
  @ManyToOne(() => PatientTreatment, { nullable: true }) @JoinColumn({ name: 'patientTreatmentId' }) patientTreatment: PatientTreatment;
  @Column('uuid') treatmentId: string;
  @ManyToOne(() => Treatment) @JoinColumn({ name: 'treatmentId' }) treatment: Treatment;
  /** trazabilidad: quién atendió */
  @Column('uuid') physiotherapistId: string;
  @ManyToOne(() => Physiotherapist) @JoinColumn({ name: 'physiotherapistId' }) physiotherapist: Physiotherapist;
  @Column({ type: 'uuid', nullable: true }) appointmentId: string;
  @Index() @Column({ type: 'timestamptz' }) sessionAt: Date;
  @Column({ type: 'int', nullable: true }) sessionNumber: number;
  @Column({ type: 'text', nullable: true }) observations: string;
  @Column({ type: 'text', nullable: true }) recommendations: string;
  @Column({ type: 'text', nullable: true }) evolution: string;
  @OneToMany(() => SessionProduct, (sp) => sp.session) products: SessionProduct[];
}

/* ───────────── Inventario ───────────── */

@Entity('products')
export class Product extends Base {
  @Column() name: string;
  @Column({ type: 'varchar', nullable: true, unique: true }) sku: string | null;
  @Column({ default: 'unidad' }) unit: string;
  @Column({ ...NUM, default: 0 }) minStock: number;
  @Column({ ...NUM, default: 0 }) currentStock: number;
  @Column({ default: true }) active: boolean;
  @DeleteDateColumn({ type: 'timestamptz' }) deletedAt: Date;
  @OneToMany(() => ProductBatch, (b) => b.product) batches: ProductBatch[];
}

@Entity('product_batches')
@Unique(['productId', 'lotCode'])
export class ProductBatch extends Base {
  @Column('uuid') productId: string;
  @ManyToOne(() => Product, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'productId' }) product: Product;
  @Column() lotCode: string;
  @Column({ type: 'date', nullable: true }) expiresAt: string;
  @Column({ ...NUM, default: 0 }) quantity: number;
}

@Entity('stock_movements')
export class StockMovement extends Base {
  @Index() @Column('uuid') productId: string;
  @ManyToOne(() => Product, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'productId' }) product: Product;
  @Column({ type: 'uuid', nullable: true }) batchId: string;
  @ManyToOne(() => ProductBatch, { nullable: true, onDelete: 'SET NULL' }) @JoinColumn({ name: 'batchId' }) batch: ProductBatch;
  /** in | out | adjust */
  @Column() type: string;
  @Column({ ...NUM }) quantity: number;
  @Column({ type: 'text', nullable: true }) reason: string;
  @Column({ type: 'uuid', nullable: true }) sessionId: string;
  @Column({ type: 'uuid', nullable: true }) userId: string;
}

@Entity('session_products')
export class SessionProduct extends Base {
  @Column('uuid') sessionId: string;
  @ManyToOne(() => Session, (s) => s.products, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'sessionId' }) session: Session;
  @Column('uuid') productId: string;
  @ManyToOne(() => Product) @JoinColumn({ name: 'productId' }) product: Product;
  @Column({ type: 'uuid', nullable: true }) batchId: string;
  @Column({ ...NUM }) quantity: number;
}

/* ───────────── Notas de venta y cobros (sin facturación fiscal) ───────────── */

@Entity('sale_notes')
export class SaleNote extends Base {
  @Column({ unique: true }) number: string;
  @Index() @Column('uuid') patientId: string;
  @ManyToOne(() => Patient) @JoinColumn({ name: 'patientId' }) patient: Patient;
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
  @ManyToOne(() => SaleNote, (s) => s.payments, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'saleNoteId' }) saleNote: SaleNote;
  @Column({ ...NUM }) amount: number;
  /** cash | card | transfer | qr | other */
  @Column({ default: 'cash' }) method: string;
  /** advance | partial | full */
  @Column({ default: 'partial' }) type: string;
  @Column({ nullable: true }) reference: string;
  @Index() @Column({ type: 'timestamptz', default: () => 'now()' }) paidAt: Date;
  @Column({ type: 'uuid', nullable: true }) receivedById: string;
}

export const ALL_ENTITIES = [
  Role, User, AuditLog, Physiotherapist, Patient, EmergencyContact, MedicalRecord, InformedConsent, PatientFile,
  Assessment, BodyMeasurement, Treatment, TreatmentPackage, Promotion, PatientTreatment, Appointment, Session,
  Product, ProductBatch, StockMovement, SessionProduct, SaleNote, Payment,
];
