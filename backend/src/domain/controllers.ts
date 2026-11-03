import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Inject, NotFoundException,
  Param, Patch, Post, Put, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { randomUUID } from 'crypto';
import { createReadStream, existsSync, mkdirSync, unlinkSync } from 'fs';
import { extname, join } from 'path';
import * as bcrypt from 'bcryptjs';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  Appointment, Assessment, BodyMeasurement, EmergencyContact, InformedConsent, MedicalRecord, Patient, PatientFile,
  PatientTreatment, Payment, Physiotherapist, Product, Promotion, Role, SaleNote, Session, SessionProduct, StockMovement,
  Treatment, TreatmentPackage, User, AuditLog,
} from '../entities';
import { CrudController } from '../common/crud';
import { AuthUser, CurrentUser, Perm } from '../common/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../common/guards';
import { InventoryService, SalesService } from './services';

const today = () => new Date().toISOString().slice(0, 10);
export const UPLOAD_DIR = process.env.UPLOAD_DIR || join(process.cwd(), 'uploads');

/* ───────────────────────── PACIENTES (núcleo) ───────────────────────── */

export class PatientsController extends CrudController('patients', Patient, {
  module: 'patients',
  search: ['firstName', 'lastName', 'documentId', 'code', 'phone'],
  filters: ['status', 'gender'],
  order: { createdAt: 'DESC' },
  prepare: async (b, { mode, manager }) => {
    if (mode === 'create') {
      if (!b.firstName || !b.lastName) throw new BadRequestException('Nombres y apellidos son obligatorios');
      const [{ n }] = await manager.query(`SELECT nextval('patient_code_seq') n`);
      b.code = 'PAC-' + String(n).padStart(6, '0');
    } else delete b.code;
    return b;
  },
}) {
  @Inject(DataSource) ds: DataSource;

  /** Expediente digital centralizado: todo lo del paciente en una sola respuesta */
  @Get(':id/expediente') @Perm('patients', 'view')
  async expediente(@Param('id') id: string) {
    const patient = await this.get(id);
    const m = this.ds.manager;
    const [emergencyContacts, medicalRecord, treatments, nextAppointment, lastSession, lastAssessment, latestMeasurement, firstMeasurement, counts, money] = await Promise.all([
      m.find(EmergencyContact, { where: { patientId: id } }),
      m.findOneBy(MedicalRecord, { patientId: id }),
      m.find(PatientTreatment, { where: { patientId: id }, relations: ['treatment', 'package', 'promotion'], order: { createdAt: 'DESC' } }),
      m.createQueryBuilder(Appointment, 'a').leftJoinAndSelect('a.treatment', 't').leftJoinAndSelect('a.physiotherapist', 'ph')
        .where('a.patientId = :id AND a.startsAt >= now() AND a.status IN (\'scheduled\',\'confirmed\')', { id }).orderBy('a.startsAt', 'ASC').getOne(),
      m.findOne(Session, { where: { patientId: id }, relations: ['treatment', 'physiotherapist'], order: { sessionAt: 'DESC' } }),
      m.findOne(Assessment, { where: { patientId: id }, order: { assessedOn: 'DESC', createdAt: 'DESC' } }),
      m.findOne(BodyMeasurement, { where: { patientId: id }, order: { measuredOn: 'DESC', createdAt: 'DESC' } }),
      m.findOne(BodyMeasurement, { where: { patientId: id }, order: { measuredOn: 'ASC', createdAt: 'ASC' } }),
      m.query(
        `SELECT (SELECT COUNT(*)::int FROM sessions WHERE "patientId"=$1) sessions,
                (SELECT COUNT(*)::int FROM patient_files WHERE "patientId"=$1 AND kind='photo') photos,
                (SELECT COUNT(*)::int FROM patient_files WHERE "patientId"=$1 AND kind='document') documents,
                (SELECT COUNT(*)::int FROM informed_consents WHERE "patientId"=$1 AND status='pending') pending_consents,
                (SELECT COUNT(*)::int FROM appointments WHERE "patientId"=$1 AND status='no_show') no_shows`, [id]),
      m.query(`SELECT COALESCE(SUM(balance),0)::float AS balance FROM sale_notes WHERE "patientId"=$1 AND status IN ('pending','partial')`, [id]),
    ]);
    return {
      patient, emergencyContacts, medicalRecord, treatments, nextAppointment, lastSession, lastAssessment,
      latestMeasurement, firstMeasurement, counts: counts[0], balance: money[0].balance,
    };
  }

  @Get(':id/medical-record') @Perm('patients', 'view')
  async getRecord(@Param('id') id: string) {
    await this.get(id);
    return (await this.ds.manager.findOneBy(MedicalRecord, { patientId: id })) ?? { patientId: id };
  }

  @Put(':id/medical-record') @Perm('patients', 'edit')
  async saveRecord(@Param('id') id: string, @Body() b: any) {
    await this.get(id);
    const allowed = ['history', 'chronicConditions', 'surgeries', 'allergies', 'medications', 'contraindications', 'bloodType', 'observations'];
    const data: any = {};
    for (const k of allowed) if (k in b) data[k] = b[k];
    const repo = this.ds.getRepository(MedicalRecord);
    const cur = await repo.findOneBy({ patientId: id });
    return repo.save(repo.merge(cur ?? repo.create({ patientId: id }), data));
  }
}

export class EmergencyContactsController extends CrudController('emergency-contacts', EmergencyContact, {
  module: 'patients', filters: ['patientId'], order: { createdAt: 'ASC' },
}) {}

/* ───────────────────────── ARCHIVOS / FOTOS ───────────────────────── */

const storage = diskStorage({
  destination: (_req, _file, cb) => { mkdirSync(UPLOAD_DIR, { recursive: true }); cb(null, UPLOAD_DIR); },
  filename: (_req, file, cb) => cb(null, randomUUID() + extname(file.originalname).toLowerCase()),
});
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export class PatientFilesController extends CrudController('patient-files', PatientFile, {
  module: 'files', filters: ['patientId', 'kind', 'stage', 'patientTreatmentId'], order: { takenAt: 'DESC', createdAt: 'DESC' },
  exclude: ['create', 'delete'],
}) {
  @Post('upload') @Perm('files', 'create')
  @UseInterceptors(FileInterceptor('file', {
    storage, limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (_r, f, cb) => ALLOWED.includes(f.mimetype) ? cb(null, true) : cb(new BadRequestException('Solo se permiten imágenes (jpg, png, webp) o PDF'), false),
  }))
  async upload(@UploadedFile() file: Express.Multer.File, @Body() b: any, @CurrentUser() u: AuthUser) {
    if (!file) throw new BadRequestException('Archivo requerido');
    if (!b.patientId) { unlinkSync(file.path); throw new BadRequestException('patientId es obligatorio'); }
    const kind = b.kind === 'photo' || file.mimetype.startsWith('image/') && b.kind !== 'document' ? 'photo' : 'document';
    const row = this.repo.create({
      patientId: b.patientId, kind, stage: kind === 'photo' ? (b.stage || 'before') : null, bodyArea: b.bodyArea || null,
      title: b.title || file.originalname, originalName: file.originalname, storedName: file.filename, mimeType: file.mimetype,
      size: file.size, takenAt: b.takenAt || today(), patientTreatmentId: b.patientTreatmentId || null, notes: b.notes || null, uploadedById: u.id,
    } as any);
    return this.repo.save(row);
  }

  /** Descarga autenticada (las fotos clínicas nunca se sirven públicamente) */
  @Get(':id/download') @Perm('files', 'view')
  async download(@Param('id') id: string) {
    const f = (await this.get(id)) as PatientFile;
    const path = join(UPLOAD_DIR, f.storedName);
    if (!existsSync(path)) throw new NotFoundException('Archivo no encontrado en el almacenamiento');
    return new StreamableFile(createReadStream(path), { type: f.mimeType, disposition: `inline; filename="${encodeURIComponent(f.originalName)}"` });
  }

  @Delete(':id') @Perm('files', 'delete')
  async removeFile(@Param('id') id: string) {
    const f = (await this.get(id)) as PatientFile;
    await this.repo.remove(f as any);
    try { unlinkSync(join(UPLOAD_DIR, f.storedName)); } catch { /* ya no existe */ }
    return { ok: true };
  }
}

export class ConsentsController extends CrudController('consents', InformedConsent, {
  module: 'consents', relations: ['treatment'], filters: ['patientId', 'status'], order: { createdAt: 'DESC' },
  prepare: (b, { mode }) => { if (mode === 'update') { delete b.status; delete b.signedAt; } return b; },
}) {
  @Patch(':id/sign') @Perm('consents', 'edit')
  async sign(@Param('id') id: string, @Body() b: any) {
    await this.get(id);
    await this.repo.update(id, { status: 'signed', signedAt: new Date(), documentFileId: b?.documentFileId ?? null });
    return this.get(id);
  }
  @Patch(':id/revoke') @Perm('consents', 'authorize')
  async revoke(@Param('id') id: string) {
    await this.get(id);
    await this.repo.update(id, { status: 'revoked' });
    return this.get(id);
  }
}

/* ───────────────────────── VALORACIONES / MEDIDAS ───────────────────────── */

export class AssessmentsController extends CrudController('assessments', Assessment, {
  module: 'assessments', relations: ['physiotherapist'], filters: ['patientId', 'type', 'physiotherapistId'],
  order: { assessedOn: 'DESC', createdAt: 'DESC' }, dateField: 'assessedOn',
  prepare: async (b, { mode, manager }) => {
    if (mode === 'create') {
      if (!b.patientId) throw new BadRequestException('patientId es obligatorio');
      if (!b.type) b.type = (await manager.countBy(Assessment, { patientId: b.patientId })) === 0 ? 'initial' : 'periodic';
    }
    return b;
  },
}) {}

export class MeasurementsController extends CrudController('measurements', BodyMeasurement, {
  module: 'measurements', filters: ['patientId'], order: { measuredOn: 'DESC', createdAt: 'DESC' }, dateField: 'measuredOn',
  prepare: async (b, { mode, manager, existing }) => {
    if (mode === 'create' && !b.patientId) throw new BadRequestException('patientId es obligatorio');
    const w = b.weight ?? existing?.weight;
    let h = b.height ?? existing?.height;
    if (!h) { // reutiliza la última talla registrada
      const last = await manager.findOne(BodyMeasurement, { where: { patientId: b.patientId ?? existing?.patientId }, order: { measuredOn: 'DESC' } });
      h = last?.height;
      if (h && !b.height && mode === 'create') b.height = h;
    }
    if (w && h) b.bmi = Math.round((Number(w) / Math.pow(Number(h) / 100, 2)) * 100) / 100;
    return b;
  },
}) {}

/* ───────────────────────── CATÁLOGO ───────────────────────── */

export class TreatmentsController extends CrudController('treatments', Treatment, {
  module: 'catalog', search: ['name'], filters: ['active'], order: { name: 'ASC' },
}) {}
export class PackagesController extends CrudController('packages', TreatmentPackage, {
  module: 'catalog', search: ['name'], filters: ['active'], order: { name: 'ASC' },
}) {}
export class PromotionsController extends CrudController('promotions', Promotion, {
  module: 'catalog', search: ['name'], filters: ['active'], order: { createdAt: 'DESC' },
}) {}
export class PhysiotherapistsController extends CrudController('physiotherapists', Physiotherapist, {
  module: 'physiotherapists', search: ['fullName'], filters: ['active'], relations: ['user'], order: { fullName: 'ASC' },
}) {}

/* ───────────────────────── TRATAMIENTOS DEL PACIENTE ───────────────────────── */

export class PatientTreatmentsController extends CrudController('patient-treatments', PatientTreatment, {
  module: 'patient-treatments', relations: ['treatment', 'package', 'promotion'], filters: ['patientId', 'status', 'treatmentId'],
  order: { createdAt: 'DESC' },
  prepare: async (b, { mode, manager }) => {
    if (mode === 'update') { delete b.usedSessions; delete b.patientId; delete b.treatmentId; return b; }
    if (!b.patientId || !b.treatmentId) throw new BadRequestException('patientId y treatmentId son obligatorios');
    if (!b.totalSessions) b.totalSessions = (await manager.findOneByOrFail(Treatment, { id: b.treatmentId })).sessions;
    b.usedSessions = 0; b.status = 'active';
    return b;
  },
}) {
  @Inject(DataSource) ds: DataSource;
  @Inject(SalesService) sales: SalesService;

  /**
   * Compra de tratamiento o paquete (con promoción opcional):
   * crea los tratamientos del paciente, la nota de venta y, si se indica, el anticipo.
   */
  @Post('purchase') @Perm('patient-treatments', 'create')
  purchase(@Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      if (!b.patientId) throw new BadRequestException('patientId es obligatorio');
      if (!b.treatmentId && !b.packageId) throw new BadRequestException('Seleccione un tratamiento o un paquete');
      await m.findOneByOrFail(Patient, { id: b.patientId });
      const startDate = b.startDate || today();
      const items: { treatmentId: string; sessions: number }[] = [];
      let base = 0, concept = '', validity = Number(b.validityDays) || 90;
      if (b.packageId) {
        const pkg = await m.findOneBy(TreatmentPackage, { id: b.packageId });
        if (!pkg || !pkg.active) throw new NotFoundException('Paquete no disponible');
        items.push(...pkg.items.map((i) => ({ treatmentId: i.treatmentId, sessions: Number(i.sessions) })));
        base = Number(b.price ?? pkg.price); concept = `Paquete: ${pkg.name}`; validity = pkg.validityDays;
      } else {
        const t = await m.findOneBy(Treatment, { id: b.treatmentId });
        if (!t || !t.active) throw new NotFoundException('Tratamiento no disponible');
        const sessions = Number(b.sessions) || t.sessions;
        items.push({ treatmentId: t.id, sessions });
        base = Number(b.price ?? Number(t.price) * sessions); concept = `${t.name} (${sessions} sesiones)`;
      }
      let discount = Number(b.discount) || 0;
      let promo: Promotion | null = null;
      if (b.promotionId) {
        promo = await m.findOneBy(Promotion, { id: b.promotionId });
        const d = today();
        if (!promo || !promo.active || (promo.startsOn && promo.startsOn > d) || (promo.endsOn && promo.endsOn < d)) throw new BadRequestException('La promoción no está vigente');
        discount += Math.round(base * Number(promo.discountPercent)) / 100;
        concept += ` · Promo: ${promo.name}`;
      }
      const total = Math.max(0, base - discount);
      const totalSessions = items.reduce((a, i) => a + i.sessions, 0) || 1;
      const exp = new Date(startDate + 'T00:00:00'); exp.setDate(exp.getDate() + validity);
      const created: PatientTreatment[] = [];
      for (const i of items) {
        created.push(await m.save(m.create(PatientTreatment, {
          patientId: b.patientId, treatmentId: i.treatmentId, packageId: b.packageId ?? null, promotionId: b.promotionId ?? null,
          totalSessions: i.sessions, usedSessions: 0, status: 'active', startDate, expiresAt: exp.toISOString().slice(0, 10),
          price: Math.round((total * i.sessions) / totalSessions * 100) / 100, notes: b.notes,
        })));
      }
      let saleNote: SaleNote | null = null;
      if (b.createSaleNote !== false) {
        saleNote = await this.sales.create(m, {
          patientId: b.patientId, concept, items: [{ description: concept, quantity: 1, unitPrice: base }], discount, userId: u.id,
          advance: b.advance && Number(b.advance.amount) > 0 ? b.advance : undefined,
        });
      }
      return { patientTreatments: created, saleNote };
    });
  }
}

/* ───────────────────────── CITAS ───────────────────────── */

async function assertNoOverlap(m: EntityManager, p: { physiotherapistId: string; startsAt: any; endsAt: any; excludeId?: string }) {
  const rows = await m.query(
    `SELECT 1 FROM appointments WHERE "physiotherapistId"=$1 AND status NOT IN ('cancelled','no_show')
       AND "startsAt" < $3 AND "endsAt" > $2 AND ($4::uuid IS NULL OR id <> $4) LIMIT 1`,
    [p.physiotherapistId, p.startsAt, p.endsAt, p.excludeId ?? null]);
  if (rows.length) throw new ConflictException('El fisioterapeuta ya tiene una cita en ese horario');
}
const APPT_STATUS = ['scheduled', 'confirmed', 'attended', 'no_show', 'cancelled'];

export class AppointmentsController extends CrudController('appointments', Appointment, {
  module: 'appointments', relations: ['patient', 'treatment', 'physiotherapist'],
  filters: ['patientId', 'physiotherapistId', 'status', 'treatmentId'], dateField: 'startsAt', order: { startsAt: 'ASC' },
  prepare: async (b, { mode, manager, existing }) => {
    if (mode === 'update') { delete b.status; delete b.rescheduleCount; delete b.patientId; }
    const physio = b.physiotherapistId ?? existing?.physiotherapistId;
    const startsAt = b.startsAt ?? existing?.startsAt;
    if (mode === 'create' && (!b.patientId || !physio || !startsAt)) throw new BadRequestException('Paciente, fisioterapeuta y fecha/hora son obligatorios');
    if (mode === 'create' || b.startsAt || b.endsAt || b.physiotherapistId) {
      let endsAt = b.endsAt ?? (mode === 'update' ? existing.endsAt : undefined);
      if (!endsAt) {
        const t = b.treatmentId ? await manager.findOneBy(Treatment, { id: b.treatmentId }) : null;
        endsAt = new Date(new Date(startsAt).getTime() + (t?.durationMinutes ?? 45) * 60000).toISOString();
        b.endsAt = endsAt;
      }
      if (new Date(endsAt) <= new Date(startsAt)) throw new BadRequestException('La hora de fin debe ser posterior al inicio');
      await assertNoOverlap(manager, { physiotherapistId: physio, startsAt, endsAt, excludeId: existing?.id });
    }
    if (mode === 'create') b.status = 'scheduled';
    return b;
  },
}) {
  @Inject(DataSource) ds: DataSource;

  @Patch(':id/status') @Perm('appointments', 'edit')
  async setStatus(@Param('id') id: string, @Body() b: any) {
    if (!APPT_STATUS.includes(b.status)) throw new BadRequestException('Estado inválido');
    await this.get(id);
    await this.repo.update(id, { status: b.status, cancelReason: b.status === 'cancelled' ? b.reason ?? null : null });
    return this.get(id);
  }

  @Patch(':id/reschedule') @Perm('appointments', 'edit')
  async reschedule(@Param('id') id: string, @Body() b: any) {
    const a = (await this.get(id)) as Appointment;
    if (!b.startsAt) throw new BadRequestException('Indique la nueva fecha y hora');
    const physio = b.physiotherapistId ?? a.physiotherapistId;
    const dur = new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime();
    const endsAt = b.endsAt ?? new Date(new Date(b.startsAt).getTime() + dur).toISOString();
    await assertNoOverlap(this.ds.manager, { physiotherapistId: physio, startsAt: b.startsAt, endsAt, excludeId: id });
    await this.repo.update(id, { startsAt: b.startsAt, endsAt, physiotherapistId: physio, status: 'scheduled', rescheduleCount: a.rescheduleCount + 1, cancelReason: null });
    return this.get(id);
  }
}

/* ───────────────────────── SESIONES (con descuento de inventario) ───────────────────────── */

export class SessionsController extends CrudController('sessions', Session, {
  module: 'sessions', relations: ['patient', 'treatment', 'physiotherapist', 'products', 'products.product'],
  filters: ['patientId', 'physiotherapistId', 'treatmentId', 'patientTreatmentId'], dateField: 'sessionAt', order: { sessionAt: 'DESC' },
  exclude: ['create', 'delete'],
  prepare: (b) => { for (const k of ['patientId', 'patientTreatmentId', 'treatmentId', 'physiotherapistId', 'sessionNumber', 'appointmentId']) delete b[k]; return b; },
}) {
  @Inject(DataSource) ds: DataSource;
  @Inject(InventoryService) inv: InventoryService;

  @Post() @Perm('sessions', 'create')
  register(@Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      if (!b.patientId) throw new BadRequestException('patientId es obligatorio');
      if (!b.physiotherapistId) throw new BadRequestException('Debe indicar el fisioterapeuta que atendió la sesión');
      let pt: PatientTreatment | null = null;
      if (b.patientTreatmentId) {
        pt = await m.findOne(PatientTreatment, { where: { id: b.patientTreatmentId, patientId: b.patientId }, lock: { mode: 'pessimistic_write' } });
        if (!pt) throw new NotFoundException('Tratamiento del paciente no encontrado');
        if (pt.status === 'suspended') throw new BadRequestException('El tratamiento está suspendido');
        if (pt.usedSessions >= pt.totalSessions) throw new BadRequestException('Sesiones agotadas: renueve o adquiera un nuevo paquete');
      }
      const treatmentId = b.treatmentId ?? pt?.treatmentId;
      if (!treatmentId) throw new BadRequestException('Indique el tratamiento realizado');
      const session = await m.save(m.create(Session, {
        patientId: b.patientId, patientTreatmentId: pt?.id ?? null, treatmentId, physiotherapistId: b.physiotherapistId,
        appointmentId: b.appointmentId ?? null, sessionAt: b.sessionAt ? new Date(b.sessionAt) : new Date(),
        sessionNumber: pt ? pt.usedSessions + 1 : null, observations: b.observations, recommendations: b.recommendations, evolution: b.evolution,
      } as any));
      if (pt) {
        pt.usedSessions += 1;
        pt.status = pt.usedSessions >= pt.totalSessions ? 'finished' : 'in_progress';
        await m.save(pt);
      }
      for (const p of (b.products ?? []).filter((x: any) => x.productId && Number(x.quantity) > 0)) {
        const used = await this.inv.consume(m, { productId: p.productId, quantity: Number(p.quantity), batchId: p.batchId, reason: 'Uso en sesión', sessionId: session.id, userId: u.id });
        for (const x of used) await m.save(m.create(SessionProduct, { sessionId: session.id, productId: p.productId, batchId: x.batchId, quantity: x.quantity }));
      }
      if (b.appointmentId) await m.update(Appointment, { id: b.appointmentId }, { status: 'attended' });
      return m.findOne(Session, { where: { id: session.id }, relations: ['patient', 'treatment', 'physiotherapist', 'products', 'products.product'] });
    });
  }

  /** Anular una sesión devuelve la sesión al paquete y repone el inventario */
  @Delete(':id') @Perm('sessions', 'delete')
  cancelSession(@Param('id') id: string, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      const s = await m.findOne(Session, { where: { id }, relations: ['products'] });
      if (!s) throw new NotFoundException('Sesión no encontrada');
      if (s.patientTreatmentId) {
        const pt = await m.findOne(PatientTreatment, { where: { id: s.patientTreatmentId }, lock: { mode: 'pessimistic_write' } });
        if (pt) {
          pt.usedSessions = Math.max(0, pt.usedSessions - 1);
          if (pt.status !== 'suspended') pt.status = pt.usedSessions === 0 ? 'active' : 'in_progress';
          await m.save(pt);
        }
      }
      for (const sp of s.products) {
        if (sp.batchId) {
          await m.query(`UPDATE product_batches SET quantity = quantity + $1 WHERE id=$2`, [sp.quantity, sp.batchId]);
          await m.save(m.create(StockMovement, { productId: sp.productId, batchId: sp.batchId, type: 'in', quantity: sp.quantity, reason: 'Reversión por anulación de sesión', sessionId: id, userId: u.id }));
          await this.inv.refreshStock(m, sp.productId);
        }
      }
      await m.remove(s);
      return { ok: true };
    });
  }
}

/* ───────────────────────── INVENTARIO ───────────────────────── */

export class ProductsController extends CrudController('products', Product, {
  module: 'inventory', search: ['name', 'sku'], filters: ['active'], relations: ['batches'], order: { name: 'ASC' },
  prepare: (b, { mode }) => { delete b.currentStock; if (b.sku === '') b.sku = null; return b; },
}) {}

@Controller('inventory')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InventoryController {
  constructor(private ds: DataSource, private inv: InventoryService) {}

  @Get('movements') @Perm('inventory', 'view')
  async movements(@Query() q: any) {
    const where: any = {};
    if (q.productId) where.productId = q.productId;
    if (q.type) where.type = q.type;
    const limit = Math.min(500, parseInt(q.limit) || 100);
    const [data, total] = await this.ds.getRepository(StockMovement).findAndCount({ where, relations: ['product', 'batch'], order: { createdAt: 'DESC' }, take: limit });
    return { data, total };
  }

  /** type: in (entrada con lote) | out (salida manual, FEFO) | adjust (fija cantidad de un lote) */
  @Post('movements') @Perm('inventory', 'create')
  move(@Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction((m): Promise<any> => {
      if (b.type === 'in') return this.inv.addStock(m, { ...b, userId: u.id });
      if (b.type === 'out') return this.inv.consume(m, { ...b, reason: b.reason || 'Salida manual', userId: u.id }).then((used) => ({ used }));
      if (b.type === 'adjust') return this.inv.adjust(m, { ...b, userId: u.id });
      throw new BadRequestException('Tipo de movimiento inválido (in | out | adjust)');
    });
  }
}

/* ───────────────────────── NOTAS DE VENTA ───────────────────────── */

export class SalesController extends CrudController('sales', SaleNote, {
  module: 'sales', relations: ['patient', 'payments'], search: ['number', 'concept'], filters: ['patientId', 'status'],
  dateField: 'soldOn', order: { createdAt: 'DESC' }, exclude: ['create', 'delete'],
  prepare: (b) => (b.notes !== undefined ? { notes: b.notes } : {}), // montos solo se modifican con pagos/anulación
}) {
  @Inject(DataSource) ds: DataSource;
  @Inject(SalesService) sales: SalesService;

  @Post() @Perm('sales', 'create')
  create2(@Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      const n = await this.sales.create(m, { ...b, userId: u.id });
      return m.findOne(SaleNote, { where: { id: n.id }, relations: ['patient', 'payments'] });
    });
  }

  @Post(':id/payments') @Perm('sales', 'edit')
  pay(@Param('id') id: string, @Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      await this.sales.addPayment(m, id, b, u.id);
      return m.findOne(SaleNote, { where: { id }, relations: ['patient', 'payments'] });
    });
  }

  @Patch(':id/cancel') @Perm('sales', 'authorize')
  async cancel(@Param('id') id: string, @Body() b: any) {
    if (!b?.reason) throw new BadRequestException('Indique el motivo de la anulación');
    await this.get(id);
    await this.repo.update(id, { status: 'cancelled', cancelReason: b.reason });
    return this.get(id);
  }
}

export class PaymentsController extends CrudController('payments', Payment, {
  module: 'sales', relations: ['saleNote', 'saleNote.patient'], filters: ['saleNoteId', 'method'], dateField: 'paidAt',
  order: { paidAt: 'DESC' }, exclude: ['create', 'update', 'delete'],
}) {}

/* ───────────────────────── USUARIOS / ROLES / AUDITORÍA ───────────────────────── */

export class UsersController extends CrudController('users', User, {
  module: 'users', relations: ['role'], search: ['fullName', 'email'], filters: ['active', 'roleId'], order: { fullName: 'ASC' }, exclude: ['delete'],
  prepare: async (b, { mode }) => {
    if (b.password) {
      if (String(b.password).length < 8) throw new BadRequestException('La contraseña debe tener al menos 8 caracteres');
      b.passwordHash = await bcrypt.hash(b.password, 10);
    } else if (mode === 'create') throw new BadRequestException('La contraseña es obligatoria');
    delete b.password;
    if (b.email) b.email = String(b.email).trim().toLowerCase();
    return b;
  },
}) {}

export class RolesController extends CrudController('roles', Role, {
  module: 'users', order: { name: 'ASC' }, exclude: ['create', 'delete'],
  prepare: (b, { existing }) => {
    if (existing?.name === 'Administrador') throw new ForbiddenException('El rol Administrador no puede modificarse');
    return { permissions: b.permissions };
  },
}) {}

export class AuditController extends CrudController('audit-logs', AuditLog, {
  module: 'audit', search: ['userEmail', 'entity', 'action'], filters: ['userId', 'action', 'entity', 'entityId'],
  dateField: 'createdAt', order: { createdAt: 'DESC' }, exclude: ['create', 'update', 'delete'],
}) {}

export const DOMAIN_CONTROLLERS = [
  PatientsController, EmergencyContactsController, PatientFilesController, ConsentsController, AssessmentsController,
  MeasurementsController, TreatmentsController, PackagesController, PromotionsController, PhysiotherapistsController,
  PatientTreatmentsController, AppointmentsController, SessionsController, ProductsController, InventoryController,
  SalesController, PaymentsController, UsersController, RolesController, AuditController,
];
