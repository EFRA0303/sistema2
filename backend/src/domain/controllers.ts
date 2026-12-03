import { AUTO_STATUS_CTE } from './patient-status';
import { ACTIONS, MODULES } from '../common/permissions';
import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Inject, NotFoundException,
  Param, Patch, Post, Put, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { createReadStream, existsSync } from 'fs';
import { extname } from 'path';
import { abs, freeName, moveFile, removeFile, saveRaw, saveWebp, slug, stamp } from '../common/storage';
import * as bcrypt from 'bcryptjs';
import { cleanPromo, promoBadge, promoDiscount, PromoContext } from './promos';
import { DataSource, EntityManager, In } from 'typeorm';
import { ProductBatch, Expense,
  Appointment, Assessment, BodyMeasurement, BusinessHours, EmergencyContact, InformedConsent, MedicalRecord, Patient, PatientFile,
  PatientTreatment, Payment, Physiotherapist, Product, Company, Promotion, Receipt, Role, SaleNote, Session, SessionProduct, StockMovement,
  Treatment, TreatmentCategory, BodyMeasureType, AssessmentOption, ProductCategory, TreatmentPackage, User, AuditLog,
} from '../entities';
import { fromDb } from '../db-names';
import { CrudController } from '../common/crud';
import { AuthUser, CurrentUser, Perm, ownPhysio } from '../common/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../common/guards';
import { InventoryService, SalesService } from './services';
import { assertStaffAvailable, clockOf, localParts } from './availability';

/** Días máximos entre una valoración inicial y la compra para poder usarla como medición inicial de esa compra */
export const INITIAL_MAX_DAYS = 60;
const today = () => new Date().toISOString().slice(0, 10);

/* ───────────────────────── PACIENTES (núcleo) ───────────────────────── */

const ctx_isAdmin = (u: any) => u?.role === 'Administrador';

export class PatientsController extends CrudController('patients', Patient, {
  module: 'patients',
  search: ['firstName', 'lastName', 'documentId', 'code', 'phone'],
  codeSearch: { field: 'code', prefix: 'PAC', pad: 6 },
  filters: ['status', 'gender'],
  order: { createdAt: 'DESC' },
  prepare: async (b, { mode, manager, existing, user }) => {
    if (mode === 'create') {
      if (!b.firstName || !b.lastName) throw new BadRequestException('Nombres y apellidos son obligatorios');
      const [{ n }] = await manager.query(`SELECT nextval('secuencia_codigo_paciente') n`);
      b.code = 'PAC-' + String(n).padStart(6, '0');
      b.status = 'active'; delete b.statusReason; delete b.statusUntil; delete b.statusSince;   // el estado inicial lo fija el sistema
    } else {
      delete b.code; delete b.statusSince;
      if (b.status !== undefined && b.status !== existing.status) {
        const admin = ctx_isAdmin(user);
        if (existing.status === 'blocked' && !admin) throw new ForbiddenException('Solo el administrador puede cambiar el estado de un paciente bloqueado');
        const reason = typeof b.statusReason === 'string' ? b.statusReason.trim() : '';
        if (b.status === 'blocked') {
          if (!admin) throw new ForbiddenException('Solo el administrador puede bloquear a un paciente');
          if (reason.length < 3) throw new BadRequestException('Indique el motivo del bloqueo (por ejemplo, la deuda pendiente)');
          b.statusReason = reason; b.statusUntil = null; b.statusSince = new Date();
        } else if (b.status === 'paused') {
          if (reason.length < 3) throw new BadRequestException('Indique el motivo de la pausa');
          b.statusReason = reason; b.statusUntil = b.statusUntil || null; b.statusSince = new Date();
        } else if (b.status === 'active' || b.status === 'auto') {   // quitar pausa/bloqueo: vuelve el cálculo automático
          const [r] = await manager.query(`${AUTO_STATUS_CTE(true)} SELECT nuevo FROM t`, [existing.id]);
          b.status = r?.nuevo ?? 'active'; b.statusReason = null; b.statusUntil = null; b.statusSince = null;
        } else throw new BadRequestException('Ese estado lo calcula el sistema solo: solo puede ponerse «En pausa» o «Bloqueado» a mano');
      } else { delete b.status; }
      if (b.status === undefined) { delete b.statusReason; delete b.statusUntil; }
    }
    // Un paciente = un expediente: no se permite repetir el documento de identidad
    const doc = typeof b.documentId === 'string' ? b.documentId.trim() : '';
    if (doc) {
      b.documentId = doc;
      const dup = await manager.createQueryBuilder(Patient, 'p').where('lower(p.documentId) = lower(:doc)', { doc }).andWhere(existing?.id ? 'p.id <> :id' : '1=1', { id: existing?.id }).getOne();
      if (dup) throw new ConflictException(`Ya existe un paciente con ese documento: ${dup.code} · ${dup.firstName} ${dup.lastName}`);
    }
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
        `SELECT (SELECT COUNT(*)::int FROM sesiones WHERE paciente_id=$1) sessions,
                (SELECT COUNT(*)::int FROM archivos_paciente WHERE paciente_id=$1 AND clase='photo') photos,
                (SELECT COUNT(*)::int FROM archivos_paciente WHERE paciente_id=$1 AND clase='document') documents,
                (SELECT COUNT(*)::int FROM consentimientos_informados WHERE paciente_id=$1 AND estado='pending') pending_consents,
                (SELECT COUNT(*)::int FROM citas WHERE paciente_id=$1 AND estado='no_show') no_shows`, [id]),
      m.query(`SELECT COALESCE(SUM(saldo),0)::float AS balance FROM notas_venta WHERE paciente_id=$1 AND estado IN ('pending','partial')`, [id]),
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
  async saveRecord(@Param('id') id: string, @Body() b: any, @CurrentUser() u: AuthUser) {
    await this.get(id);
    const allowed = ['history', 'chronicConditions', 'surgeries', 'allergies', 'medications', 'contraindications', 'bloodType', 'observations'];
    const data: any = {};
    for (const k of allowed) if (k in b) data[k] = b[k];
    const repo = this.ds.getRepository(MedicalRecord);
    const cur = await repo.findOneBy({ patientId: id });
    // Antecedentes estructurados: se limpian y de ellos se derivan las columnas de texto (alergias, medicamentos…) que usa el resto del sistema
    const oldSum: Record<string, string> = {}; const newSum: Record<string, string> = {};
    if (b.details && typeof b.details === 'object') {
      const det = cleanDetails(b.details);
      Object.assign(data, legacyFromDetails(det), { details: det });
      for (const [k, sec] of Object.entries<any>(det.sections)) newSum[k] = summarize(sec);
      newSum.observations = det.observations ?? '';
      for (const [k, v] of Object.entries(det.life)) newSum['life_' + k] = v;
      const od = (cur as any)?.details;
      if (od?.sections) { for (const [k, sec] of Object.entries<any>(od.sections)) oldSum[k] = summarize(sec); oldSum.observations = od.observations ?? ''; for (const [k, v] of Object.entries<any>(od.life ?? {})) oldSum['life_' + k] = String(v); }
      else if (cur) Object.assign(oldSum, { chronic: cur.chronicConditions ?? '', allergies: cur.allergies ?? '', medications: cur.medications ?? '', surgeries: cur.surgeries ?? '', restrictions: cur.contraindications ?? '', observations: cur.observations ?? '' });
    }
    // Historial de cambios: qué campo cambió, de qué a qué, quién y cuándo
    const changes: Record<string, { from: string | null; to: string | null }> = {};
    for (const k of Object.keys(oldSum)) if (!(k in newSum)) newSum[k] = '';
    for (const k of Object.keys(newSum)) { const from = (oldSum[k] ?? '').trim() || null, to = newSum[k].trim() || null; if (from !== to) changes[k] = { from, to }; }
    for (const k of Object.keys(data)) { if (k === 'details' || (b.details && k in legacyKeys)) continue; const from = ((cur as any)?.[k] ?? null) || null, to = data[k] || null; if (from !== to) changes[k] = { from, to }; }
    const saved = await repo.save(repo.merge(cur ?? repo.create({ patientId: id }), data));
    if (Object.keys(changes).length) await this.ds.getRepository(AuditLog).save({ userId: u.id, userEmail: u.email, action: 'update', entity: 'medical_record', entityId: id, detail: { by: u.fullName, changes } } as any);
    return saved;
  }

  @Get(':id/medical-record/history') @Perm('patients', 'view')
  async recordHistory(@Param('id') id: string) {
    await this.get(id);
    const rows = await this.ds.getRepository(AuditLog).find({ where: { entity: 'medical_record', entityId: id }, order: { createdAt: 'DESC' }, take: 100 });
    return rows.map((r) => ({ id: r.id, at: r.createdAt, by: r.detail?.by ?? r.userEmail, changes: r.detail?.changes ?? {} }));
  }
}

export class EmergencyContactsController extends CrudController('emergency-contacts', EmergencyContact, {
  module: 'patients', filters: ['patientId'], order: { createdAt: 'ASC' },
}) {}

/* ───────────────────────── ARCHIVOS / FOTOS ───────────────────────── */

const storage = memoryStorage(); // se procesa en memoria: las imágenes se convierten a WEBP y se guardan con nombre ordenado
const STAGE_ES: Record<string, string> = { before: 'antes', during: 'durante', after: 'despues' };
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export class PatientFilesController extends CrudController('patient-files', PatientFile, {
  module: 'files', filters: ['patientId', 'kind', 'stage', 'patientTreatmentId', 'sessionId', 'consentId'], order: { takenAt: 'DESC', createdAt: 'DESC' },
  exclude: ['create', 'delete'],
}) {
  @Post('upload') @Perm('files', 'create')
  @UseInterceptors(FileInterceptor('file', {
    storage, limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (_r, f, cb) => ALLOWED.includes(f.mimetype) ? cb(null, true) : cb(new BadRequestException('Solo se permiten imágenes (jpg, png, webp) o PDF'), false),
  }))
  async upload(@UploadedFile() file: Express.Multer.File, @Body() b: any, @CurrentUser() u: AuthUser) {
    if (!file) throw new BadRequestException('Archivo requerido');
    if (!b.patientId) throw new BadRequestException('patientId es obligatorio');
    const patient = await this.repo.manager.findOne(Patient, { where: { id: b.patientId } });
    if (!patient) throw new NotFoundException('Paciente no encontrado');
    const isConsent = /^[0-9a-f-]{36}$/i.test(b.consentId ?? '');
    const kind = isConsent ? 'document' : b.kind === 'photo' || file.mimetype.startsWith('image/') && b.kind !== 'document' ? 'photo' : 'document';
    const stage = kind === 'photo' ? (b.stage || 'before') : null;
    // uploads/pacientes/<CÓDIGO>/fotos|documentos/<tipo>_<detalle>_<AAAAMMDD-HHMMSS>.<ext>
    const dir = `pacientes/${slug(patient.code, 30).toUpperCase()}/${kind === 'photo' ? 'fotos' : 'documentos'}`;
    let name = kind === 'photo'
      ? ['foto', STAGE_ES[stage as string] ?? slug(String(stage)), b.bodyArea ? slug(b.bodyArea, 24) : null, stamp()].filter(Boolean).join('_')
      : ['documento', slug(b.title || file.originalname.replace(/\.[^.]+$/, ''), 40), stamp()].join('_');
    let title = b.title || file.originalname, originalName = file.originalname;
    const ext = (extname(file.originalname).replace('.', '') || (file.mimetype === 'application/pdf' ? 'pdf' : 'jpg')).toLowerCase().replace('jpeg', 'jpg');
    if (isConsent) {
      // Consentimiento_<códigoPaciente>_ID-<idServicio>.<ext>; los siguientes archivos del mismo consentimiento llevan _02, _03… (sin pisar los anteriores)
      const prev = await this.repo.find({ where: { consentId: b.consentId } as any });
      const used = prev.map((f) => { const m = /_(\d{2})\.[^.]+$/.exec(f.originalName); return m ? Number(m[1]) : 1; });
      const next = used.length ? Math.max(...used) + 1 : 1;
      const base = `Consentimiento_${patient.code}_ID-${slug(String(b.serviceLabel || 'x'), 12).toUpperCase()}${next > 1 ? `_${String(next).padStart(2, '0')}` : ''}`;
      name = base; originalName = `${base}.${ext}`; title = originalName;
    }
    let saved: { rel: string; size: number }, mime = file.mimetype;
    if (file.mimetype.startsWith('image/') && !isConsent) {   // los consentimientos se guardan en su formato original (se descargan tal cual)
      try { saved = await saveWebp(file.buffer, { dir, name, maxSide: 2400, quality: 82 }); mime = 'image/webp'; }
      catch { throw new BadRequestException('El archivo no es una imagen válida'); }
    } else saved = saveRaw(file.buffer, { dir, name, ext: isConsent ? ext : (extname(file.originalname).replace('.', '') || 'pdf').toLowerCase() });
    const row = this.repo.create({
      patientId: b.patientId, kind, stage, bodyArea: b.bodyArea || null, sessionId: /^[0-9a-f-]{36}$/i.test(b.sessionId ?? '') ? b.sessionId : null, consentId: /^[0-9a-f-]{36}$/i.test(b.consentId ?? '') ? b.consentId : null,
      title, originalName, storedName: saved.rel, mimeType: mime,
      size: saved.size, takenAt: b.takenAt || today(), patientTreatmentId: b.patientTreatmentId || null, notes: b.notes || null, uploadedById: u.id,
    } as any);
    return this.repo.save(row);
  }

  /** Renombra los archivos de un consentimiento que se subieron con otro nombre: Consentimiento_<códigoPaciente>_ID-<idServicio>[_02…].<ext> */
  @Post('consent-rename') @Perm('files', 'edit')
  async consentRename(@Body() b: any) {
    if (!/^[0-9a-f-]{36}$/i.test(b?.consentId ?? '')) throw new BadRequestException('consentId inválido');
    const files = await this.repo.find({ where: { consentId: b.consentId } as any, order: { createdAt: 'ASC' } });
    if (!files.length) return [];
    const patient = await this.repo.manager.findOne(Patient, { where: { id: files[0].patientId } });
    if (!patient) throw new NotFoundException('Paciente no encontrado');
    const label = slug(String(b.serviceLabel || 'x'), 12).toUpperCase();
    const ok = /^Consentimiento_.+_ID-.+?(?:_(\d{2}))?\.[^.]+$/;
    const seq = (f: PatientFile) => { const m = ok.exec(f.originalName); return m ? Number(m[1] ?? 1) : 0; };
    let next = Math.max(0, ...files.map(seq)) + 1;
    for (const f of files) {
      if (seq(f)) continue;
      const ext = (extname(f.originalName).replace('.', '') || extname(f.storedName).replace('.', '') || 'pdf').toLowerCase().replace('jpeg', 'jpg');
      const base = `Consentimiento_${patient.code}_ID-${label}${next > 1 ? `_${String(next).padStart(2, '0')}` : ''}`; next++;
      const dir = f.storedName.split('/').slice(0, -1).join('/'); const sext = extname(f.storedName).replace('.', '') || ext;
      const rel = `${dir}/${freeName(dir, base, sext)}`;
      try { moveFile(abs(f.storedName), rel); } catch { continue; }   // si el archivo físico no está, no se toca el registro
      f.storedName = rel; f.originalName = `${base}.${ext}`; f.title = f.originalName; await this.repo.save(f);
    }
    return this.repo.find({ where: { consentId: b.consentId } as any, order: { createdAt: 'ASC' } });
  }

  /** Descarga autenticada (las fotos clínicas nunca se sirven públicamente) */
  @Get(':id/download') @Perm('files', 'view')
  async download(@Param('id') id: string) {
    const f = (await this.get(id)) as PatientFile;
    const path = abs(f.storedName);
    if (!existsSync(path)) throw new NotFoundException('Archivo no encontrado en el almacenamiento');
    return new StreamableFile(createReadStream(path), { type: f.mimeType, disposition: `inline; filename="${encodeURIComponent(f.originalName)}"` });
  }

  @Delete(':id') @Perm('files', 'delete')
  async removeFile(@Param('id') id: string) {
    const f = (await this.get(id)) as PatientFile;
    await this.repo.remove(f as any);
    removeFile(f.storedName);
    return { ok: true };
  }
}

export class ConsentsController extends CrudController('consents', InformedConsent, {
  module: 'consents', relations: ['treatment'], filters: ['patientId', 'status', 'purchaseKey'], order: { createdAt: 'DESC' },
  prepare: (b, { mode }) => { if (mode === 'update') { delete b.status; delete b.signedAt; } return b; },
}) {
  @Patch(':id/sign') @Perm('consents', 'edit')
  async sign(@Param('id') id: string, @Body() b: any) {
    await this.get(id);
    await this.repo.update(id, { status: 'signed', signedAt: new Date(), documentFileId: b?.documentFileId ?? null });
    return this.get(id);
  }
  /** Vuelve a «pendiente» (por ejemplo, si se quitaron los archivos adjuntos) */
  @Patch(':id/reopen') @Perm('consents', 'edit')
  async reopen(@Param('id') id: string) {
    await this.get(id);
    await this.repo.update(id, { status: 'pending', signedAt: null as any, documentFileId: null as any });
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

const OPT_KEY = /^[a-z0-9_]{1,40}$/i;
const VITAL_RANGE: Record<string, [number, number, string, number]> = { hr: [20, 250, 'La frecuencia cardíaca', 0], rr: [4, 80, 'La frecuencia respiratoria', 0], temp: [30, 45, 'La temperatura', 1] };
/** Valores iniciales de las opciones configurables (se crean la primera vez que se piden) */
const OPTION_SEEDS: Record<string, any[]> = {
  objective: ['Mejorar contorno corporal', 'Reducir grasa localizada', 'Reducir flacidez', 'Reducir celulitis', 'Tonificar y reafirmar', 'Mantenimiento'].map((name) => ({ name, key: name })),
  zone: ['Abdomen', 'Cintura', 'Brazos', 'Muslos', 'Glúteos'].map((name) => ({ name, key: name })),
  vital: [['pa', 'Presión arterial', 'mmHg'], ['hr', 'Frecuencia cardíaca', 'lpm'], ['rr', 'Frecuencia respiratoria', 'rpm'], ['temp', 'Temperatura', '°C']].map(([key, name, unit]) => ({ key, name, unit })),
  criterion: [{ key: 'flac', name: 'Flacidez', options: ['Ausente', 'Leve', 'Moderada', 'Marcada'] }, { key: 'cel', name: 'Celulitis estética', options: ['Ausente', 'Presente'] }, { key: 'adi', name: 'Adiposidad localizada', options: ['Ausente', 'Presente'] }],
  photo: [{ key: 'front', name: 'Frente' }, { key: 'profile', name: 'Perfil' }, { key: 'back', name: 'Espalda' }],
  /** Tipo de valoración: decide qué datos se toman (las claves son fijas; el nombre se puede cambiar) */
  track: [{ key: 'body', name: 'Reducción corporal' }, { key: 'face', name: 'Facial y piel' }, { key: 'therapy', name: 'Terapéutico y relajación' }, { key: 'none', name: 'Sin medición' }],
  /** Facial y piel · Evaluación de la piel (escala 0 a 10; con unidad = medida libre, ej. cm) */
  skin: [{ key: 'sk_flac', name: 'Flacidez' }, { key: 'sk_text', name: 'Textura de la piel' }, { key: 'sk_manch', name: 'Manchas' }, { key: 'sk_arr', name: 'Arrugas' }, { key: 'sk_pap', name: 'Contorno de papada', unit: 'cm' }],
  /** Facial y piel · Zonas faciales evaluadas */
  facezone: ['Frente', 'Contorno de ojos', 'Mejillas', 'Mandíbula', 'Papada', 'Cuello'].map((name, i) => ({ key: 'fz_' + i, name })),
  /** Terapéutico · Dolor y tensión (escala 0 a 10) */
  pain: [{ key: 'pn_dolor', name: 'Dolor' }, { key: 'pn_tension', name: 'Nivel de tensión' }],
  /** Terapéutico · Movilidad y zonas tratadas (texto libre) */
  mobility: [{ key: 'mb_zona', name: 'Zona de dolor o tensión' }, { key: 'mb_desde', name: 'Desde cuándo' }, { key: 'mb_rango', name: 'Rango de movimiento' }, { key: 'mb_contr', name: 'Contracturas' }],
};
/** Limpia y valida los datos estructurados de una valoración */
function cleanAssessment(raw: any, prev: any) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const str = (v: any, max: number) => String(v ?? '').trim().slice(0, max);
  const num = (v: any, lo: number, hi: number, label: string, dec = 2) => {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(String(v).replace(',', '.'));
    if (!Number.isFinite(n) || n < lo || n > hi) throw new BadRequestException(`${label} debe estar entre ${lo} y ${hi}.`);
    return Math.round(n * 10 ** dec) / 10 ** dec;
  };
  const out: any = { objective: str(d.objective, 120), zones: (Array.isArray(d.zones) ? d.zones : []).map((z: any) => str(z, 40)).filter((z: string, i: number, a: string[]) => z && a.indexOf(z) === i).slice(0, 40) };
  // Tipo de valoración y sus datos propios (los de «Reducción corporal» siguen en weight/height/rows/zoneEval)
  out.track = ['body', 'face', 'therapy', 'none'].includes(d.track) ? d.track : (prev?.track ?? 'body');
  out.scales = {}; for (const [k, v] of Object.entries(d.scales ?? {}).slice(0, 30)) { if (!OPT_KEY.test(k)) continue; const n = num(v, 0, 300, 'Un valor de la evaluación'); if (n !== null) out.scales[k] = n; }
  out.faceZones = {}; for (const [k, v] of Object.entries(d.faceZones ?? {}).slice(0, 30)) { const t = str(v, 24); if (OPT_KEY.test(k) && t && t !== 'Sin evaluar') out.faceZones[k] = t; }
  out.texts = {}; for (const [k, v] of Object.entries(d.texts ?? {}).slice(0, 30)) { const t = str(v, 300); if (OPT_KEY.test(k) && t) out.texts[k] = t; }
  out.vitals = {};
  for (const [k, v] of Object.entries(d.vitals ?? {}).slice(0, 30)) {
    if (!OPT_KEY.test(k) || v === null || v === undefined || String(v).trim() === '') continue;
    if (k === 'pa') {
      const pa = str(v, 10);
      if (!/^\d{2,3}\/\d{2,3}$/.test(pa)) throw new BadRequestException('La presión arterial debe tener el formato 120/80.');
      out.vitals.pa = pa;
    } else if (VITAL_RANGE[k]) { const [lo, hi, label, dec] = VITAL_RANGE[k]; out.vitals[k] = num(v, lo, hi, label, dec); }
    else out.vitals[k] = str(v, 20);
  }
  out.weight = num(d.weight, 1, 400, 'El peso'); out.height = num(d.height, 50, 250, 'La estatura (en cm)', 1);
  out.rows = (Array.isArray(d.rows) ? d.rows : []).slice(0, 30).map((r: any) => ({ name: str(r?.name, 40), value: num(r?.value, 1, 300, `La medida «${str(r?.name, 40)}»`, 1) })).filter((r: any) => r.name && r.value !== null);
  out.zoneEval = {};
  for (const z of out.zones) {
    const e = d.zoneEval?.[z] ?? {};
    const o: any = { notes: str(e.notes, 1000) };
    for (const [k, v] of Object.entries(e).slice(0, 40)) if (k !== 'notes' && OPT_KEY.test(k) && str(v, 30)) o[k] = str(v, 30);
    out.zoneEval[z] = o;
  }
  out.photoConsent = d.photoConsent === true;
  const uuid = /^[0-9a-f-]{36}$/i; const ph = d.photos ?? {};
  out.photos = {}; for (const k of Object.keys(ph).slice(0, 12)) if (OPT_KEY.test(k) && uuid.test(ph[k] ?? '')) out.photos[k] = ph[k];
  out.photoLabels = {}; for (const k of Object.keys(out.photos)) { const l = str(d.photoLabels?.[k], 40); if (l) out.photoLabels[k] = l; }   // nombre de las fotos extra de esta valoración
  out.treatmentId = uuid.test(d.treatmentId ?? '') ? d.treatmentId : null;
  out.sessions = num(d.sessions, 1, 100, 'Las sesiones estimadas', 0);
  out.linkedPtId = d.linkedPtId === undefined ? (prev?.linkedPtId ?? null) : (uuid.test(d.linkedPtId ?? '') ? d.linkedPtId : null);   // tratamiento/paquete que el paciente YA tiene (distinto del propuesto)
  out.linkedSaleNoteId = d.linkedSaleNoteId === undefined ? (prev?.linkedSaleNoteId ?? null) : (uuid.test(d.linkedSaleNoteId ?? '') ? d.linkedSaleNoteId : null);   // compra exacta del paquete
  // Una misma valoración inicial reciente puede servir a varias compras; la final apunta al control de la última sesión que reutiliza
  out.linkedSaleNoteIds = d.linkedSaleNoteIds === undefined ? (prev?.linkedSaleNoteIds ?? (out.linkedSaleNoteId ? [out.linkedSaleNoteId] : []))
    : (Array.isArray(d.linkedSaleNoteIds) ? d.linkedSaleNoteIds : []).filter((x: any, i: number, a: any[]) => uuid.test(x ?? '') && a.indexOf(x) === i).slice(0, 12);
  if (out.linkedSaleNoteId && !out.linkedSaleNoteIds.includes(out.linkedSaleNoteId)) out.linkedSaleNoteIds.push(out.linkedSaleNoteId);
  out.sourceMeasurementId = d.sourceMeasurementId === undefined ? (prev?.sourceMeasurementId ?? null) : (uuid.test(d.sourceMeasurementId ?? '') ? d.sourceMeasurementId : null);
  out.linkedPackageId = d.linkedPackageId === undefined ? (prev?.linkedPackageId ?? null) : (uuid.test(d.linkedPackageId ?? '') ? d.linkedPackageId : null);
  const c = d.comp ?? {};
  out.comp = { fat: num(c.fat, 1, 80, 'La grasa corporal (%)', 1), muscle: num(c.muscle, 1, 150, 'La masa muscular (kg)', 1), visceral: num(c.visceral, 1, 60, 'La grasa visceral', 0), water: num(c.water, 10, 80, 'El agua corporal (%)', 1) };
  if (prev?.measurementId) out.measurementId = prev.measurementId;
  return out;
}
export class AssessmentsController extends CrudController('assessments', Assessment, {
  module: 'assessments', relations: ['physiotherapist'], filters: ['patientId', 'type', 'physiotherapistId'],
  order: { assessedOn: 'DESC', createdAt: 'DESC' }, dateField: 'assessedOn',
  prepare: async (b, { mode, manager, existing }) => {
    await catalogCode(b, mode, manager, 'secuencia_codigo_valoracion', 'VAL');   // VAL-0001: código único de la valoración (no se edita)
    delete b.saleNoteId; delete b.saleNote;   // el cobro solo se registra con «Registrar pago»
    if (mode === 'create') {
      if (!b.patientId) throw new BadRequestException('patientId es obligatorio');
      if (!b.type) b.type = (await manager.countBy(Assessment, { patientId: b.patientId })) === 0 ? 'initial' : 'periodic';
    }
    if ('details' in b) {
      const d = cleanAssessment(b.details, (existing as any)?.details);
      if (d.linkedPtId) {
        const pid = b.patientId ?? (existing as any)?.patientId;
        if (!(await manager.countBy(PatientTreatment, { id: d.linkedPtId, patientId: pid }))) throw new BadRequestException('El tratamiento o paquete a vincular no pertenece a este paciente.');
      }
      if (d.linkedPackageId) {
        const pid = b.patientId ?? (existing as any)?.patientId;
        if (!(await manager.countBy(PatientTreatment, { packageId: d.linkedPackageId, patientId: pid, ...(d.linkedSaleNoteId ? { saleNoteId: d.linkedSaleNoteId } : {}) }))) throw new BadRequestException('El paquete a vincular no pertenece a este paciente.');
      }
      {
        const pid = b.patientId ?? (existing as any)?.patientId; const type = b.type ?? (existing as any)?.type; const on = String(b.assessedOn ?? (existing as any)?.assessedOn ?? todayLocalStr()).slice(0, 10);
        for (const nid of d.linkedSaleNoteIds) {
          const note = await manager.findOne(SaleNote, { where: { id: nid, patientId: pid } as any });
          if (!note || note.status === 'cancelled') throw new BadRequestException('La compra a vincular no existe, está anulada o no es de este paciente.');
          // La valoración inicial solo sirve a una compra si es reciente: una antigua ya no representa el estado del paciente
          if (type === 'initial') {
            const days = Math.round((new Date(String((note as any).createdAt instanceof Date ? (note as any).createdAt.toISOString() : (note as any).createdAt).slice(0, 10)).getTime() - new Date(on).getTime()) / 86400000);
            if (days > INITIAL_MAX_DAYS) throw new BadRequestException(`Esta valoración tiene ${days} días respecto de la compra: pasó el máximo de ${INITIAL_MAX_DAYS} días. Registre una valoración nueva o tome el control en la sesión 1.`);
          }
        }
        if (d.sourceMeasurementId) {
          const src = await manager.findOne(BodyMeasurement, { where: { id: d.sourceMeasurementId, patientId: pid } as any });
          if (!src) throw new BadRequestException('El control que quiere reutilizar no pertenece a este paciente.');
          const prevId = (existing as any)?.details?.measurementId;
          if (prevId && prevId !== src.id) {   // la medición que había generado esta valoración se reemplaza por el control reutilizado (solo si es la suya, no tomada en una sesión)
            const old = await manager.findOne(BodyMeasurement, { where: { id: prevId, patientId: pid } as any });
            if (old && !old.sessionId && old.notes === 'Registrada desde una valoración') await manager.delete(BodyMeasurement, old.id);
          }
          d.measurementId = src.id;   // la valoración final usa ese mismo registro: mismas medidas y fotos, sin duplicarlas
        }
      }
      b.details = d;
      b.goals = d.objective || null;                 // se mantienen las columnas clásicas (resumen, comparación, alertas)
      if ('conclusion' in b) { b.diagnosis = String(b.conclusion ?? '').trim().slice(0, 2000) || null; delete b.conclusion; }
      // Las medidas pasan también a «Medidas y evolución»; si la valoración se corrige, la medida vinculada se corrige igual
      // Facial y terapéutico: sus escalas también viajan a «Medidas y evolución» como medidas con nombre
      const scaleExtra: Record<string, number> = {};
      for (const [k, v] of Object.entries(d.scales ?? {})) { const o = await manager.findOne(AssessmentOption, { where: { key: k } as any }); scaleExtra[o?.name ?? k] = v as number; }
      if ((d.weight || d.rows.length || Object.keys(scaleExtra).length) && !d.sourceMeasurementId) {
        // Cada fila se guarda en su columna propia (sin importar mayúsculas, tildes ni «(cm)»); el resto va a «otras medidas»
        const norm = (t: string) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)/g, '').trim().toLowerCase();
        const COLS: [string, RegExp][] = [['waist', /^cintura$/], ['abdomen', /^abdomen$|umbilical/], ['hip', /^cadera$/], ['arms', /^brazos?$/], ['legs', /^piernas?$/]];
        const cols: Record<string, number | null> = { waist: null, abdomen: null, hip: null, arms: null, legs: null }; const extra: Record<string, number> = {};
        d.rows.forEach((r: any) => { const c = COLS.find(([k, re]) => cols[k] == null && re.test(norm(r.name))); if (c) cols[c[0]] = r.value; else extra[r.name] = r.value; });
        Object.assign(extra, scaleExtra);
        const bmi = d.weight && d.height ? Math.round((d.weight / Math.pow(d.height / 100, 2)) * 100) / 100 : null;
        const vals: any = { weight: d.weight, height: d.height, bmi, ...cols, extra };
        if (b.assessedOn) vals.measuredOn = b.assessedOn;
        if (d.measurementId && await manager.findOne(BodyMeasurement, { where: { id: d.measurementId } })) await manager.update(BodyMeasurement, d.measurementId, vals);
        else {
          const m = await manager.save(BodyMeasurement, manager.create(BodyMeasurement, { ...vals, patientId: b.patientId ?? (existing as any)?.patientId, measuredOn: vals.measuredOn || (existing as any)?.assessedOn || todayLocalStr(), notes: 'Registrada desde una valoración' } as any));
          d.measurementId = (m as any).id;
        }
      }
    } else delete (b as any).conclusion;
    return b;
  },
}) {
  @Inject(DataSource) ds: DataSource;
  @Inject(SalesService) sales: SalesService;
  /** Cobro (opcional) de la valoración: crea su recibo de pago y registra el pago completo en efectivo o QR */
  @Post(':id/charge') @Perm('sales', 'create')
  charge(@Param('id') id: string, @Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      const a = await m.findOne(Assessment, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!a) throw new NotFoundException('Valoración no encontrada');
      if (a.saleNoteId) { const prev = await m.findOneBy(SaleNote, { id: a.saleNoteId }); if (prev && prev.status !== 'cancelled') throw new ConflictException('Esta valoración ya fue cobrada'); }
      const amount = Math.round(Number(b?.amount) * 100) / 100;
      if (!(amount > 0) || amount > 1000000) throw new BadRequestException('Indique el costo de la valoración (mayor a 0)');
      const method = b?.method === 'qr' ? 'qr' : 'cash';
      const label = `Valoración${a.code ? ` ${a.code}` : ''}`;
      const note = await this.sales.create(m, { patientId: a.patientId, concept: label, items: [{ description: label, quantity: 1, unitPrice: amount }], userId: u.id, advance: { amount, method } });
      await m.update(Assessment, id, { saleNoteId: note.id });
      return { id, saleNote: note };
    });
  }
  /** Opciones configurables del formulario (objetivos, zonas a evaluar, signos vitales, criterios de evaluación y posiciones de foto) */
  @Get('meta/options') @Perm('assessments', 'view')
  async options() {
    const repo = this.ds.getRepository(AssessmentOption);
    for (const [kind, seeds] of Object.entries(OPTION_SEEDS)) {
      if ((await repo.countBy({ kind })) === 0) await repo.save(seeds.map((x: any, i: number) => repo.create({ kind, position: i, active: true, unit: null, options: [], ...x } as any) as unknown as AssessmentOption));
    }
    return { options: await repo.find({ order: { kind: 'ASC', position: 'ASC', name: 'ASC' } }) };
  }
  /** Medidas predefinidas (catálogo) y, para quien administra el catálogo, las medidas que las fisioterapeutas agregan por su cuenta */
  @Get('meta/measure-types') @Perm('assessments', 'view')
  async measureTypes(@CurrentUser() u: AuthUser) {
    const repo = this.ds.getRepository(BodyMeasureType);
    if ((await repo.count()) === 0) {
      await repo.save(['Cintura', 'Abdomen umbilical', 'Abdomen superior', 'Abdomen inferior'].map((name, i) => repo.create({ name, position: i, active: i < 2 })));
    }
    // «Abdomen» solo ya no existe: la medida del abdomen es «Abdomen umbilical» (se unifican catálogo y valoraciones ya guardadas)
    const plain = await repo.findOneBy({ name: 'Abdomen' });
    if (plain) {
      const umb = await repo.findOne({ where: { name: 'Abdomen umbilical' } });
      if (umb) { await repo.update(umb.id, { active: true }); await repo.delete(plain.id); } else await repo.update(plain.id, { name: 'Abdomen umbilical' });
      await this.ds.query(`UPDATE valoraciones v SET detalles = jsonb_set(v.detalles, '{rows}', (SELECT jsonb_agg(CASE WHEN r->>'name' = 'Abdomen' THEN jsonb_set(r, '{name}', '"Abdomen umbilical"') ELSE r END) FROM jsonb_array_elements(v.detalles->'rows') r)) WHERE v.detalles->'rows' @> '[{"name":"Abdomen"}]'::jsonb`);
    }
    const types = await repo.find({ order: { position: 'ASC', name: 'ASC' } });
    let suggestions: { name: string; uses: number }[] = [];
    if (u.permissions?.catalog?.includes?.('edit') || (u as any).isAdmin) {
      const known = new Set(types.map((t) => t.name.toLowerCase()));
      const rows: any[] = await this.ds.query(`SELECT r->>'name' AS name, count(*)::int AS uses FROM valoraciones v, jsonb_array_elements(COALESCE(v.detalles->'rows','[]'::jsonb)) r GROUP BY 1 ORDER BY 2 DESC`);
      suggestions = rows.filter((r) => r.name && !known.has(String(r.name).toLowerCase())).slice(0, 12);
    }
    return { types, suggestions };
  }
}
const OPT_KINDS = Object.keys(OPTION_SEEDS);
export class AssessmentOptionsController extends CrudController('assessment-options', AssessmentOption, {
  module: 'catalog', filters: ['kind', 'active'], order: { kind: 'ASC', position: 'ASC' },
  prepare: async (b, { mode, manager, existing }) => {
    const ex: any = existing;
    if (mode === 'create') {
      if (!OPT_KINDS.includes(b.kind)) throw new BadRequestException('Tipo de opción no válido');
      if (b.kind === 'track') throw new BadRequestException('Los tipos de valoración no se pueden crear: solo renombrar u ocultar.');
    } else { delete b.kind; delete b.key; }
    const kind = ex?.kind ?? b.kind;
    if ('name' in b || mode === 'create') {
      const name = String(b.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
      if (name.length < 2) throw new BadRequestException('Escriba el nombre');
      const dup = await manager.createQueryBuilder(AssessmentOption, 't').where('t.kind = :k AND lower(t.name) = lower(:n)', { k: kind, n: name }).getOne();
      if (dup && dup.id !== ex?.id) throw new BadRequestException('Ya existe una opción con ese nombre');
      b.name = name;
    }
    if (['vital', 'skin', 'pain'].includes(kind) && 'unit' in b) b.unit = String(b.unit ?? '').trim().slice(0, 12) || null; else if (!['vital', 'skin', 'pain'].includes(kind)) delete b.unit;
    if (kind === 'criterion' && ('options' in b || mode === 'create')) {
      const list = (Array.isArray(b.options) ? b.options : []).map((x: any) => String(x ?? '').trim().slice(0, 24)).filter((x: string, i: number, a: string[]) => x && a.indexOf(x) === i).slice(0, 8);
      if (list.length < 1) throw new BadRequestException('Indique al menos una opción de respuesta');
      b.options = list;
    } else if (kind !== 'criterion') delete b.options;
    if (mode === 'create') {
      b.key = kind === 'objective' || kind === 'zone' ? b.name : 'c' + Math.random().toString(36).slice(2, 10);
      if (b.position === undefined) b.position = ((await manager.createQueryBuilder(AssessmentOption, 't').select('max(t.position)', 'm').where('t.kind = :k', { k: kind }).getRawOne())?.m ?? -1) + 1;
    }
    return b;
  },
}) {}
export class BodyMeasureTypesController extends CrudController('body-measure-types', BodyMeasureType, {
  module: 'catalog', filters: ['active'], order: { position: 'ASC', name: 'ASC' },
  prepare: async (b, { mode, manager, existing }) => {
    if ('name' in b || mode === 'create') {
      const name = String(b.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
      if (name.length < 2) throw new BadRequestException('Escriba el nombre de la medida');
      const dup = await manager.createQueryBuilder(BodyMeasureType, 't').where('lower(t.name) = lower(:n)', { n: name }).getOne();
      if (dup && dup.id !== (existing as any)?.id) throw new BadRequestException('Ya existe una medida con ese nombre');
      b.name = name;
    }
    if (mode === 'create' && b.position === undefined) b.position = ((await manager.maximum(BodyMeasureType, 'position' as any, {} as any)) ?? -1) + 1;
    return b;
  },
}) {}

export class MeasurementsController extends CrudController('measurements', BodyMeasurement, {
  module: 'measurements', filters: ['patientId'], order: { measuredOn: 'DESC', createdAt: 'DESC' }, dateField: 'measuredOn',
  prepare: async (b, { mode, manager, existing }) => {
    if (mode === 'create' && !b.patientId) throw new BadRequestException('patientId es obligatorio');
    delete b.sessionId; delete b.kind;   // los controles de sesión los crea el registro de la sesión
    if ('saleNoteId' in b) {
      if (!b.saleNoteId) b.saleNoteId = null;
      else if (!(await manager.countBy(SaleNote, { id: b.saleNoteId, patientId: b.patientId ?? existing?.patientId } as any))) throw new BadRequestException('La compra elegida no pertenece a este paciente.');
    }
    if ('photos' in b) { const ph: Record<string, string> = {}; for (const [k, v] of Object.entries(b.photos ?? {}).slice(0, 12)) if (/^[\w-]{1,40}$/.test(k) && /^[0-9a-f-]{36}$/i.test(String(v))) ph[k] = String(v); b.photos = ph; }
    // Rangos razonables: evita errores de digitación (p. ej. la talla en metros daría un IMC absurdo)
    const RANGE: [string, string, number, number][] = [['weight', 'El peso', 1, 400], ['height', 'La estatura (en cm)', 50, 250], ['waist', 'La cintura', 1, 300], ['abdomen', 'El abdomen', 1, 300], ['hip', 'La cadera', 1, 300], ['arms', 'Los brazos', 1, 150], ['legs', 'Las piernas', 1, 200]];
    for (const [k, label, lo, hi] of RANGE) {
      if (b[k] === undefined || b[k] === null || b[k] === '') continue;
      const v = Number(b[k]);
      if (!Number.isFinite(v) || v < lo || v > hi) throw new BadRequestException(`${label} debe estar entre ${lo} y ${hi}${k === 'weight' ? ' kg' : ' cm'}.`);
    }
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
}) {
  @Inject(DataSource) ds: DataSource;

  /**
   * Evolución del paciente por compra: todas las mediciones con su papel (inicial / control / final / suelta),
   * las compras a las que sirven, la sesión donde se tomaron y si esa sesión fue anulada.
   */
  @Get('evolution') @Perm('measurements', 'view')
  async evolution(@Query('patientId') patientId: string) {
    if (!patientId) throw new BadRequestException('patientId es obligatorio');
    const [rows, assessments] = await Promise.all([
      this.ds.getRepository(BodyMeasurement).find({ where: { patientId } as any, order: { measuredOn: 'ASC', createdAt: 'ASC' } }),
      this.ds.getRepository(Assessment).find({ where: { patientId } as any }),
    ]);
    const sids = rows.map((r) => r.sessionId).filter(Boolean) as string[];
    const sessions = sids.length ? await this.ds.getRepository(Session).find({ where: { id: In(sids) } as any }) : [];
    const pts = sessions.length ? await this.ds.getRepository(PatientTreatment).find({ where: { id: In(sessions.map((x) => x.patientTreatmentId).filter(Boolean)) } as any }) : [];
    const nids = [...new Set(rows.map((r) => r.saleNoteId).filter(Boolean) as string[])];
    const notes = nids.length ? await this.ds.getRepository(SaleNote).find({ where: { id: In(nids) } as any }) : [];
    const byM = new Map<string, any[]>();
    for (const a of assessments) { const mid = (a as any).details?.measurementId; if (mid && (a.type === 'initial' || a.type === 'final')) byM.set(mid, [...(byM.get(mid) ?? []), a]); }
    const data = rows.map((r) => {
      const ses = r.sessionId ? sessions.find((x) => x.id === r.sessionId) : null;
      const pt = ses ? pts.find((x) => x.id === ses.patientTreatmentId) : null;
      const note = r.saleNoteId ? notes.find((x) => x.id === r.saleNoteId) : null;
      const annulled = !!r.sessionId && (!ses || pt?.status === 'cancelled' || note?.status === 'cancelled');
      const vals = byM.get(r.id) ?? [];
      const ini = vals.find((a) => a.type === 'initial'), fin = vals.find((a) => a.type === 'final');
      const ids = (a: any) => [...new Set([...(a?.details?.linkedSaleNoteIds ?? []), a?.details?.linkedSaleNoteId].filter(Boolean))] as string[];
      const role = fin ? 'final' : ini ? 'initial' : (r.sessionId || r.kind === 'control') ? 'control' : 'measure';
      const saleNoteIds = [...new Set([...(r.saleNoteId ? [r.saleNoteId] : []), ...ids(fin), ...ids(ini)])];
      const a = fin ?? ini;
      return {
        id: r.id, measuredOn: r.measuredOn, role, saleNoteId: r.saleNoteId, saleNoteIds, sessionId: r.sessionId, sessionNumber: ses?.sessionNumber ?? null, annulled,
        assessmentId: a?.id ?? null, assessmentCode: a?.code ?? null, assessmentType: a?.type ?? null, photos: r.photos ?? {}, notes: r.notes,
        weight: r.weight, height: r.height, bmi: r.bmi, waist: r.waist, abdomen: r.abdomen, hip: r.hip, arms: r.arms, legs: r.legs, extra: r.extra ?? {},
      };
    });
    // Tipo de valoración (reducción corporal, facial, terapéutico, sin medición) de cada compra, según su valoración inicial vinculada
    const tracks: Record<string, string> = {};
    for (const a of [...assessments].sort((x, y) => String(x.assessedOn).localeCompare(String(y.assessedOn)))) {
      const t = (a as any).details?.track; if (!t) continue;
      for (const n of [...((a as any).details?.linkedSaleNoteIds ?? []), (a as any).details?.linkedSaleNoteId].filter(Boolean)) tracks[n] = t;
    }
    // Datos de la valoración inicial / final de cada compra que no viven en las mediciones (zonas, textos y fotos)
    const vals: Record<string, { initial?: any; final?: any }> = {};
    for (const a of [...assessments].sort((x, y) => String(x.assessedOn).localeCompare(String(y.assessedOn)))) {
      if (a.type !== 'initial' && a.type !== 'final') continue;
      const d = (a as any).details ?? {};
      const info = { code: a.code, assessedOn: a.assessedOn, track: d.track ?? 'body', faceZones: d.faceZones ?? {}, texts: d.texts ?? {}, photos: d.photos ?? {} };
      for (const n of [...(d.linkedSaleNoteIds ?? []), d.linkedSaleNoteId].filter(Boolean)) vals[n] = { ...(vals[n] ?? {}), [a.type]: info };
    }
    return { data, tracks, vals, initialMaxDays: INITIAL_MAX_DAYS };
  }
}

/* ───────────────────────── CATÁLOGO ───────────────────────── */

/** Código correlativo del catálogo: TRA-0001, PAQ-0001, PRO-0001 (se asigna al crear y no se puede cambiar). */
const catalogCode = async (b: any, mode: string, manager: any, seq: string, prefix: string) => {
  if (mode === 'create') { const [{ n }] = await manager.query(`SELECT nextval('${seq}') n`); b.code = `${prefix}-${String(n).padStart(4, '0')}`; } else delete b.code;
};
export class CategoriesController extends CrudController('categories', TreatmentCategory, {
  module: 'catalog', search: ['name', 'code'], codeSearch: { field: 'code', prefix: 'CAT', pad: 4 }, filters: ['active'], order: { name: 'ASC' },
  prepare: async (b, { mode, manager }) => { await catalogCode(b, mode, manager, 'secuencia_codigo_categoria', 'CAT'); return b; },
}) {}
export class TreatmentsController extends CrudController('treatments', Treatment, {
  module: 'catalog', search: ['name', 'code'], codeSearch: { field: 'code', prefix: 'TRA', pad: 4 }, filters: ['active', 'categoryId'], relations: ['category'], order: { name: 'ASC' },
  // El tratamiento solo guarda su precio unitario (una sesión). Las sesiones y precios por cantidad se manejan en los paquetes.
  prepare: async (b, { mode, manager }) => {
    await catalogCode(b, mode, manager, 'secuencia_codigo_tratamiento', 'TRA');
    delete b.totalPrice; delete b.sessions; delete b.category; delete b.photoAt; delete b.photoFile;
    if (b.categoryId === '') b.categoryId = null;
    if ('benefits' in b) {   // lista de beneficios: textos cortos, sin vacíos ni repetidos (máx. 12)
      const raw = Array.isArray(b.benefits) ? b.benefits : String(b.benefits ?? '').split('\n');
      const seen = new Set<string>(); const out: string[] = [];
      for (const x of raw) { const t = String(x ?? '').trim().replace(/\s+/g, ' '); if (!t) continue; if (t.length > 90) throw new BadRequestException('Cada beneficio debe tener máximo 90 caracteres'); if (!seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t); } }
      if (out.length > 12) throw new BadRequestException('Máximo 12 beneficios por tratamiento');
      b.benefits = out;
    }
    if ('price' in b) { const p = Number(b.price); if (!Number.isFinite(p) || p < 0) throw new BadRequestException('El precio no es válido'); b.price = Math.round(p * 100) / 100; }
    if ('suggestedProducts' in b) {   // productos habituales: existen, cantidad > 0 y sin repetidos
      const seen = new Set<string>(); const out: { productId: string; quantity: number }[] = [];
      for (const x of Array.isArray(b.suggestedProducts) ? b.suggestedProducts : []) {
        if (!x?.productId || seen.has(x.productId)) continue;
        const q = Number(x.quantity);
        if (!Number.isFinite(q) || q <= 0) throw new BadRequestException('La cantidad de cada producto debe ser mayor a 0');
        if (!(await manager.findOneBy(Product, { id: x.productId }))) throw new BadRequestException('Uno de los productos elegidos ya no existe');
        seen.add(x.productId); out.push({ productId: x.productId, quantity: Math.round(q * 100) / 100 });
      }
      b.suggestedProducts = out;
    }
    return b;
  },
}) {}
/** Valida los tratamientos de un paquete: existen, sesiones enteras ≥ 1 y sin repetidos (los repetidos se suman). */
async function cleanItems(m: EntityManager, raw: any): Promise<{ treatmentId: string; sessions: number }[]> {
  const map = new Map<string, number>();
  for (const i of Array.isArray(raw) ? raw : []) {
    if (!i?.treatmentId) continue;
    const n = Math.floor(Number(i.sessions));
    if (!Number.isFinite(n) || n < 1) throw new BadRequestException('Cada tratamiento del paquete debe tener al menos 1 sesión');
    map.set(i.treatmentId, (map.get(i.treatmentId) ?? 0) + n);
  }
  if (!map.size) throw new BadRequestException('El paquete debe incluir al menos un tratamiento');
  for (const id of map.keys()) if (!(await m.findOneBy(Treatment, { id }))) throw new NotFoundException('Uno de los tratamientos del paquete no existe');
  return [...map].map(([treatmentId, sessions]) => ({ treatmentId, sessions }));
}
export class PackagesController extends CrudController('packages', TreatmentPackage, {
  module: 'catalog', search: ['name', 'code'], codeSearch: { field: 'code', prefix: 'PAQ', pad: 4 }, filters: ['active', 'custom'], relations: ['patient'], order: { name: 'ASC' },
  prepare: async (b, { mode, manager }) => {
    await catalogCode(b, mode, manager, 'secuencia_codigo_paquete', 'PAQ');
    delete b.patient; delete b.custom; delete b.patientId; delete b.photoAt; delete b.photoFile; // el tipo no se cambia desde el catálogo: los personalizados nacen en la compra
    if ('items' in b) b.items = await cleanItems(manager, b.items);
    if ('price' in b) { const p = Number(b.price); if (!Number.isFinite(p) || p < 0) throw new BadRequestException('El precio del paquete no es válido'); b.price = Math.round(p * 100) / 100; }
    return b;
  },
}) {
  @Inject(DataSource) ds: DataSource;
  /**
   * Paquetes con los mismos tratamientos (sin importar las sesiones) que los indicados: exactos y «similares» (comparten 2 o más).
   * De los personalizados de otros pacientes NO se muestra el paciente, solo código, sesiones y precio.
   */
  /** Código que recibirá el próximo paquete personalizado (solo informativo; se asigna de verdad al confirmar la compra). */
  @Get('match/next-code') @Perm('patient-treatments', 'create')
  async nextCode() {
    const [r] = await this.ds.query(`SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END n FROM secuencia_codigo_paquete_personalizado`);
    return { code: `PP-${String(r?.n ?? 1).padStart(4, '0')}` };
  }
  @Get('match/by-treatments') @Perm('patient-treatments', 'create')
  async matches(@Query('treatmentIds') ids: string, @Query('patientId') patientId?: string) {
    const want = [...new Set(String(ids ?? '').split(',').filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
    if (!want.length) return { exact: [], similar: [] };
    const [pkgs, used, trs] = await Promise.all([
      this.ds.getRepository(TreatmentPackage).find({ where: { active: true } }),
      this.ds.query(`SELECT DISTINCT paquete_id id FROM tratamientos_paciente WHERE paquete_id IS NOT NULL AND estado <> 'cancelled'`),
      this.ds.getRepository(Treatment).find(),
    ]);
    const live = new Set<string>(used.map((r: any) => r.id)); const name = new Map(trs.map((t) => [t.id, t.name]));
    const out: any[] = [];
    for (const p of pkgs) {
      if (p.custom && !live.has(p.id)) continue;   // personalizado nunca vendido o anulado: no es una referencia
      const have = new Set((p.items ?? []).map((i) => i.treatmentId)); const shared = want.filter((w) => have.has(w)).length;
      if (shared < Math.min(2, want.length)) continue;
      out.push({
        id: p.id, code: p.code, custom: p.custom, own: !!p.custom && !!patientId && p.patientId === patientId, price: Number(p.price), validityDays: p.validityDays,
        name: p.custom ? String(p.name).split(' · ')[0] : p.name, shared, exact: shared === want.length && have.size === want.length,
        items: (p.items ?? []).map((i) => ({ treatmentId: i.treatmentId, name: name.get(i.treatmentId) ?? 'Tratamiento', sessions: Number(i.sessions) })),
      });
    }
    out.sort((a, b) => b.shared - a.shared || Number(a.custom) - Number(b.custom));
    return { exact: out.filter((x) => x.exact).slice(0, 8), similar: out.filter((x) => !x.exact).slice(0, 5) };
  }
  /** Cuántas veces se vendió cada paquete (una compra = un paciente en una fecha de inicio). Sirve para «Más vendido». */
  @Get('stats/sold') @Perm('catalog', 'view')
  async sold() {
    const rows: { id: string; n: number }[] = await this.ds.query(`SELECT paquete_id id, COUNT(DISTINCT (paciente_id, fecha_inicio))::int n FROM tratamientos_paciente WHERE paquete_id IS NOT NULL GROUP BY paquete_id`);
    return Object.fromEntries(rows.map((r) => [r.id, r.n]));
  }
}
export class PromotionsController extends CrudController('promotions', Promotion, {
  module: 'catalog', search: ['name', 'code'], codeSearch: { field: 'code', prefix: 'PRO', pad: 4 }, filters: ['active'], order: { createdAt: 'DESC' },
  prepare: async (b, { mode, manager, existing }) => { await catalogCode(b, mode, manager, 'secuencia_codigo_promocion', 'PRO'); return cleanPromo(b, existing); },
}) {
  @Inject(DataSource) ds: DataSource;
  /** Cuántas compras usaron cada promoción. */
  @Get('stats/used') @Perm('catalog', 'view')
  async used() {
    const rows: { id: string; n: number }[] = await this.ds.query(`SELECT promocion_id id, COUNT(DISTINCT (paciente_id, fecha_inicio, COALESCE(paquete_id, tratamiento_id)))::int n FROM tratamientos_paciente WHERE promocion_id IS NOT NULL GROUP BY promocion_id`);
    return Object.fromEntries(rows.map((r) => [r.id, r.n]));
  }
}
export class PhysiotherapistsController extends CrudController('physiotherapists', Physiotherapist, {
  module: 'physiotherapists', search: ['fullName'], filters: ['active'], relations: ['user'], order: { fullName: 'ASC' },
  prepare: (b) => { if (typeof b.bio === 'string') b.bio = b.bio.trim().slice(0, 800) || null; return b; },
}) {
  /** El fisioterapeuta escribe SU nota personal desde su propio perfil (sin permiso de administración). */
  @Patch('my/profile') @UseGuards(JwtAuthGuard)
  async myProfile(@CurrentUser() u: AuthUser, @Body() b: { bio?: string }) {
    const ph = await this.repo.findOne({ where: { userId: u.id } });
    if (!ph) throw new NotFoundException('Tu usuario no está vinculado a un fisioterapeuta');
    const bio = typeof b?.bio === 'string' ? b.bio.trim().slice(0, 800) || null : null;
    await this.repo.update(ph.id, { bio });
    return { bio };
  }
}

/* ───────────────────────── TRATAMIENTOS DEL PACIENTE ───────────────────────── */

export class PatientTreatmentsController extends CrudController('patient-treatments', PatientTreatment, {
  module: 'patient-treatments', relations: ['treatment', 'package', 'promotion'], filters: ['patientId', 'status', 'treatmentId'],
  order: { createdAt: 'DESC' },
  prepare: async (b, { mode, manager }) => {
    if (mode === 'update') { delete b.usedSessions; delete b.patientId; delete b.treatmentId; return b; }
    if (!b.patientId || !b.treatmentId) throw new BadRequestException('patientId y treatmentId son obligatorios');
    if (!b.totalSessions) b.totalSessions = 1;
    b.usedSessions = 0; b.status = 'active';
    return b;
  },
}) {
  @Inject(DataSource) ds: DataSource;
  @Inject(SalesService) sales: SalesService;

  /**
   * Compra de tratamiento o paquete (con promoción opcional):
   * crea los tratamientos del paciente, el recibo de pago y, si se indica, el anticipo.
   */
  @Post('purchase') @Perm('patient-treatments', 'create')
  purchase(@Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      if (!b.patientId) throw new BadRequestException('patientId es obligatorio');
      if (!b.treatmentId && !b.packageId && !b.customItems) throw new BadRequestException('Seleccione un tratamiento o un paquete');
      const patient = await m.findOneByOrFail(Patient, { id: b.patientId });
      const startDate = b.startDate || today();
      const items: { treatmentId: string; sessions: number }[] = [];
      let base = 0, concept = '', validity = Number(b.validityDays) || 90;
      let promoCtx: Omit<PromoContext, 'base'> = { kind: 'package' };
      if (b.customItems) {
        // Paquete personalizado: se arma para este paciente (tratamientos y sesiones a medida) y queda guardado con su código
        const list = await cleanItems(m, b.customItems);
        let sum = 0;
        for (const i of list) { const t = await m.findOneByOrFail(Treatment, { id: i.treatmentId }); if (!t.active) throw new BadRequestException(`El tratamiento «${t.name}» está inactivo`); sum += Number(t.price) * i.sessions; }
        const price = b.price === undefined || b.price === null || b.price === '' ? sum : Number(b.price);
        if (!Number.isFinite(price) || price < 0) throw new BadRequestException('El precio del paquete no es válido');
        const off = sum > 0 ? ((sum - price) / sum) * 100 : 0;
        if (off > MAX_CUSTOM_DISCOUNT + 0.001) {
          if (u.role !== 'Administrador') throw new BadRequestException(`El descuento es de ${Math.round(off)} % y el máximo sin autorización es ${MAX_CUSTOM_DISCOUNT} %. Pida al administrador que registre esta compra.`);
          if (!String(b.discountReason ?? '').trim()) throw new BadRequestException(`El descuento supera el ${MAX_CUSTOM_DISCOUNT} %: escriba el motivo de la autorización.`);
          b.notes = [b.notes, `Descuento ${Math.round(off)} % autorizado por ${u.fullName}: ${String(b.discountReason).trim()}`].filter(Boolean).join(' · ');
        }
        // Se valida el anticipo antes de tomar el número, para no dejar huecos en la numeración PP si la compra falla
        if (b.createSaleNote !== false && price > 0.004 && !(Number(b.advance?.amount) > 0)) throw new BadRequestException('Registre el anticipo: la compra se paga por adelantado.');
        // Código propio y correlativo (PP-0001…); nunca se reutiliza. Sin nombre → «Paquete Personalizado PP-XXXX»
        const [{ n }] = await m.query(`SELECT nextval('secuencia_codigo_paquete_personalizado') n`);
        const code = `PP-${String(n).padStart(4, '0')}`;
        const typed = String(b.customName || '').trim();
        const label = typed || `Paquete Personalizado ${code}`;
        const pkg = await m.save(m.create(TreatmentPackage, {
          code, name: `${label} · ${patient.firstName} ${patient.lastName} (${code})`, description: b.notes || null, items: list,
          custom: true, patientId: patient.id, price: Math.round(price * 100) / 100, validityDays: validity, active: true,
        }));
        b.packageId = pkg.id; items.push(...list); base = Number(pkg.price); concept = typed ? `Paquete personalizado: ${label} (${code})` : `Paquete personalizado ${code}`; promoCtx = { kind: 'custom' };
      } else if (b.packageId) {
        const pkg = await m.findOneBy(TreatmentPackage, { id: b.packageId });
        if (!pkg || !pkg.active) throw new NotFoundException('Paquete no disponible');
        if (pkg.custom && pkg.patientId !== b.patientId) throw new BadRequestException('Ese paquete personalizado pertenece a otro paciente');
        items.push(...pkg.items.map((i) => ({ treatmentId: i.treatmentId, sessions: Number(i.sessions) })));
        base = Number(b.price ?? pkg.price); concept = `Paquete: ${pkg.name}`; validity = pkg.validityDays; promoCtx = { kind: pkg.custom ? 'custom' : 'package', packageId: pkg.id };
      } else {
        const t = await m.findOneBy(Treatment, { id: b.treatmentId });
        if (!t || !t.active) throw new NotFoundException('Tratamiento no disponible');
        const sessions = Number(b.sessions) || 1;
        items.push({ treatmentId: t.id, sessions });
        base = Number(b.price ?? Number(t.price) * sessions); concept = `${t.name} (${sessions} ${sessions === 1 ? 'sesión' : 'sesiones'})`; promoCtx = { kind: 'treatment', treatmentId: t.id, unitPrice: Number(t.price), sessions };
      }
      let discount = Number(b.discount) || 0;
      let promo: Promotion | null = null;
      if (b.promotionId) {
        promo = await m.findOneBy(Promotion, { id: b.promotionId });
        discount += promoDiscount(promo, today(), { ...promoCtx, base });
        concept += ` · Promo: ${promo!.name} (${promoBadge(promo!)})`;
      }
      const total = Math.max(0, base - discount);
      const totalSessions = items.reduce((a, i) => a + i.sessions, 0) || 1;
      // La compra se paga por adelantado: el anticipo es obligatorio y, si es de 1 sola sesión, se paga el total
      if (b.createSaleNote !== false && total > 0.004) {
        const adv = Number(b.advance?.amount) || 0;
        if (adv <= 0) throw new BadRequestException('Registre el anticipo: la compra se paga por adelantado.');
        if (totalSessions === 1 && adv < total - 0.005) throw new BadRequestException(`Un tratamiento de 1 sesión se paga completo: el anticipo debe ser igual al total (${total.toFixed(2)}).`);
      }
      const exp = new Date(startDate + 'T00:00:00'); exp.setDate(exp.getDate() + validity);
      const created: PatientTreatment[] = [];
      // El valor de cada tratamiento es proporcional a su precio suelto (no solo a la cantidad de sesiones)
      const weight = new Map<string, number>();
      for (const i of items) weight.set(i.treatmentId, Number((await m.findOneBy(Treatment, { id: i.treatmentId }))?.price || 0) * i.sessions);
      const wSum = [...weight.values()].reduce((a, x) => a + x, 0);
      for (const i of items) {
        created.push(await m.save(m.create(PatientTreatment, {
          patientId: b.patientId, treatmentId: i.treatmentId, packageId: b.packageId ?? null, promotionId: b.promotionId ?? null,
          totalSessions: i.sessions, usedSessions: 0, status: 'active', startDate, expiresAt: exp.toISOString().slice(0, 10),
          price: Math.round((wSum > 0 ? (total * weight.get(i.treatmentId)!) / wSum : (total * i.sessions) / totalSessions) * 100) / 100, notes: b.notes,
        })));
      }
      let saleNote: SaleNote | null = null;
      if (b.createSaleNote !== false) {
        saleNote = await this.sales.create(m, {
          patientId: b.patientId, concept, items: [{ description: concept, quantity: 1, unitPrice: base }], discount, userId: u.id,
          advance: b.advance && Number(b.advance.amount) > 0 ? b.advance : undefined,
        });
      }
      if (saleNote) { await m.update(PatientTreatment, { id: In(created.map((x) => x.id)) }, { saleNoteId: saleNote.id }); created.forEach((x) => (x.saleNoteId = saleNote!.id)); }
      return { patientTreatments: created, saleNote };
    });
  }
}

/* ───────────────────────── CITAS ───────────────────────── */

export async function assertNoOverlap(m: EntityManager, p: { physiotherapistId: string; startsAt: any; endsAt: any; excludeId?: string }) {
  // Cuenta también los horarios propuestos a un paciente (reservados 6 h a la espera de su respuesta)
  const rows = await m.query(
    `SELECT 1 FROM citas WHERE estado NOT IN ('cancelled','no_show') AND ($4::uuid IS NULL OR id <> $4) AND (
       (fisioterapeuta_id=$1 AND inicio < $3 AND fin > $2)
       OR (estado IN ('scheduled','confirmed') AND propuesta IS NOT NULL AND propuesta->>'physiotherapistId' = $1::text
           AND (propuesta->>'createdAt')::timestamptz > now() - interval '6 hours'
           AND (propuesta->>'startsAt')::timestamptz < $3 AND (propuesta->>'endsAt')::timestamptz > $2)) LIMIT 1`,
    [p.physiotherapistId, p.startsAt, p.endsAt, p.excludeId ?? null]);
  if (rows.length) throw new ConflictException('El fisioterapeuta ya tiene una cita en ese horario');
}
const OWN_ONLY = 'Solo puede programar y gestionar citas en su propio horario. Para otro fisioterapeuta, consulte a recepción o administración.';
/** Reprogramaciones a pedido del paciente permitidas por cita (las que causa el spa no cuentan). */
export const MAX_RESCHEDULES = 2;
/** Descuento máximo de un paquete personalizado sin autorización del administrador. */
export const MAX_CUSTOM_DISCOUNT = 30;
const APPT_STATUS = ['scheduled', 'confirmed', 'attended', 'no_show', 'cancelled'];

export class AppointmentsController extends CrudController('appointments', Appointment, {
  module: 'appointments', relations: ['patient', 'treatment', 'physiotherapist'],
  filters: ['patientId', 'physiotherapistId', 'status', 'treatmentId'], dateField: 'startsAt', order: { startsAt: 'ASC' },
  prepare: async (b, { mode, manager, existing, user }) => {
    if (mode === 'update') { delete b.status; delete b.rescheduleCount; delete b.rescheduleHistory; delete b.patientId; }
    delete b.previousPhysiotherapistId; delete b.changeReason; delete b.proposal;
    const scope = ownPhysio(user);   // fisioterapeuta: solo en su propio horario
    if (scope) {
      if (mode === 'create') { if (b.physiotherapistId && b.physiotherapistId !== scope) throw new ForbiddenException(OWN_ONLY); b.physiotherapistId = scope; }
      else if (existing.physiotherapistId !== scope || (b.physiotherapistId && b.physiotherapistId !== scope)) throw new ForbiddenException(OWN_ONLY);
    }
    // Varios tratamientos en una misma cita: treatmentId = el primero, services = detalle (nombre y minutos) y la duración es la suma
    let totalMin: number | undefined;
    {
      const UUID = /^[0-9a-f-]{36}$/i;
      let ids: string[] = [...new Set((Array.isArray(b.treatmentIds) ? b.treatmentIds : []).filter((x: any) => typeof x === 'string' && UUID.test(x)))] as string[];
      if (!ids.length && typeof b.treatmentId === 'string' && b.treatmentId) ids = [b.treatmentId];
      delete b.treatmentIds;
      // Compra (tratamiento del paciente) exacta de cada servicio marcado: la sesión se descuenta de ese paquete
      const ptIdsIn: string[] = (Array.isArray(b.patientTreatmentIds) ? b.patientTreatmentIds : []).filter((x: any) => typeof x === 'string' && UUID.test(x));
      delete b.patientTreatmentIds;
      let ptByTreatment = new Map<string, string>();
      if (ptIdsIn.length) {
        const pts = await manager.find(PatientTreatment, { where: { id: In(ptIdsIn) } });
        const pid = b.patientId ?? existing?.patientId;
        for (const x of pts) { if (x.patientId !== pid) throw new BadRequestException('El tratamiento elegido no pertenece al paciente'); ptByTreatment.set(x.treatmentId, x.id); }
      }
      if (ids.length) {
        const found = await manager.find(Treatment, { where: { id: In(ids) } });
        if (found.length !== ids.length) throw new BadRequestException('Alguno de los tratamientos elegidos no existe');
        const ordered = ids.map((id) => found.find((t) => t.id === id)!);
        b.treatmentId = ids[0];
        b.services = ordered.length > 1 ? ordered.map((t) => ({ id: t.id, name: t.name, minutes: t.durationMinutes, ...(ptByTreatment.get(t.id) ? { ptId: ptByTreatment.get(t.id) } : {}) })) : null;
        if (ptByTreatment.get(ids[0])) b.patientTreatmentId = ptByTreatment.get(ids[0]);
        totalMin = ordered.reduce((n, t) => n + (t.durationMinutes ?? 0), 0);
      } else if (b.treatmentId === null) b.services = null;
    }
    const physio = b.physiotherapistId ?? existing?.physiotherapistId;
    const startsAt = b.startsAt ?? existing?.startsAt;
    if (mode === 'create' && (!b.patientId || !physio || !startsAt)) throw new BadRequestException('Paciente, fisioterapeuta y fecha/hora son obligatorios');
    if (mode === 'create' || b.startsAt || b.endsAt || b.physiotherapistId) {
      let endsAt = b.endsAt ?? (mode === 'update' ? existing.endsAt : undefined);
      if (!endsAt) {
        const t = b.treatmentId ? await manager.findOneBy(Treatment, { id: b.treatmentId }) : null;
        endsAt = new Date(new Date(startsAt).getTime() + (totalMin ?? t?.durationMinutes ?? 45) * 60000).toISOString();
        b.endsAt = endsAt;
      }
      if (new Date(endsAt) <= new Date(startsAt)) throw new BadRequestException('La hora de fin debe ser posterior al inicio');
      await assertStaffAvailable(manager, physio, startsAt, endsAt);
      await assertNoOverlap(manager, { physiotherapistId: physio, startsAt, endsAt, excludeId: existing?.id });
    }
    if (mode === 'create') b.status = 'scheduled';
    return b;
  },
}) {
  @Inject(DataSource) ds: DataSource;

  /** Nombres del fisioterapeuta de antes y del de ahora, para el historial de reprogramaciones */
  private async physioNames(from: string, to: string) {
    const rows = await this.ds.manager.find(Physiotherapist, { where: { id: In([from, to]) } });
    const n = (id: string) => rows.find((x) => x.id === id)?.fullName;
    return { ...(n(from) ? { physio: n(from) } : {}), ...(n(to) ? { toPhysio: n(to) } : {}) };
  }

  /** Una cita con sesión registrada ya quedó cerrada como «Asistió»: no se cambia su estado ni su fecha (primero se anula la sesión) */
  private async assertNoSession(id: string) {
    if (await this.ds.manager.countBy(Session, { appointmentId: id })) throw new BadRequestException('Esta cita ya tiene su sesión registrada y quedó cerrada como «Asistió». Para cambiarla, primero anule la sesión.');
  }

  @Patch(':id/status') @Perm('appointments', 'edit')
  async setStatus(@Param('id') id: string, @Body() b: any, @CurrentUser() u: AuthUser) {
    if (!APPT_STATUS.includes(b.status)) throw new BadRequestException('Estado inválido');
    const cur = (await this.get(id)) as Appointment;
    const scope = ownPhysio(u); if (scope && cur.physiotherapistId !== scope) throw new ForbiddenException(OWN_ONLY);
    await this.assertNoSession(id);
    await this.repo.update(id, { status: b.status, cancelReason: b.status === 'cancelled' ? b.reason ?? null : null, ...(b.status === 'cancelled' || b.status === 'no_show' ? { proposal: null } : {}) });
    return this.get(id);
  }

  @Patch(':id/reschedule') @Perm('appointments', 'edit')
  async reschedule(@Param('id') id: string, @Body() b: any, @CurrentUser() u: AuthUser) {
    const a = (await this.get(id)) as Appointment;
    if (!b.startsAt) throw new BadRequestException('Indique la nueva fecha y hora');
    const scope = ownPhysio(u);
    if (scope && (a.physiotherapistId !== scope || (b.physiotherapistId && b.physiotherapistId !== scope))) throw new ForbiddenException(OWN_ONLY);
    await this.assertNoSession(id);
    const physio = b.physiotherapistId ?? a.physiotherapistId;
    const dur = new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime();
    const endsAt = b.endsAt ?? new Date(new Date(b.startsAt).getTime() + dur).toISOString();
    await assertStaffAvailable(this.ds.manager, physio, b.startsAt, endsAt);
    await assertNoOverlap(this.ds.manager, { physiotherapistId: physio, startsAt: b.startsAt, endsAt, excludeId: id });
    // Por ausencia del fisioterapeuta (cause='absence') la reprogramación la origina el spa: no cuenta como reprogramación del paciente.
    const byAbsence = b.cause === 'absence';
    if (!byAbsence && a.rescheduleCount >= MAX_RESCHEDULES && u.role !== 'Administrador') throw new BadRequestException(`Esta cita ya se reprogramó ${a.rescheduleCount} veces (máximo ${MAX_RESCHEDULES}). Solo el administrador puede volver a reprogramarla.`);
    const reason = typeof b.reason === 'string' && b.reason.trim() ? b.reason.trim().slice(0, 255) : null;
    await this.repo.update(id, { startsAt: b.startsAt, endsAt, physiotherapistId: physio, status: 'scheduled', rescheduleCount: byAbsence ? a.rescheduleCount : a.rescheduleCount + 1, rescheduleHistory: [...(a.rescheduleHistory ?? []), { from: new Date(a.startsAt).toISOString(), to: new Date(b.startsAt).toISOString(), at: new Date().toISOString(), ...(byAbsence ? { cause: 'absence' } : {}), ...(await this.physioNames(a.physiotherapistId, physio)) }], cancelReason: null, proposal: null, ...(reason ? { changeReason: reason } : {}) });
    return this.get(id);
  }

  /** Fisioterapeutas que pueden cubrir esta cita en su mismo horario (libres, con horario laboral y sin permisos/ausencias). */
  @Get(':id/alternatives') @Perm('absences', 'create')
  async alternatives(@Param('id') id: string) {
    const a = (await this.get(id)) as Appointment;
    const m = this.ds.manager; const tname = a.treatment?.name?.toLowerCase();
    const out: { id: string; fullName: string; specialty: boolean }[] = [];
    for (const p of await m.find(Physiotherapist, { where: { active: true }, order: { fullName: 'ASC' } })) {
      if (p.id === a.physiotherapistId) continue;
      try {
        await assertStaffAvailable(m, p.id, a.startsAt, a.endsAt);
        await assertNoOverlap(m, { physiotherapistId: p.id, startsAt: a.startsAt, endsAt: a.endsAt });
        out.push({ id: p.id, fullName: p.fullName, specialty: !!tname && (p.specialties ?? []).some((s) => s.toLowerCase() === tname) });
      } catch { /* no disponible */ }
    }
    return { data: out.sort((x, y) => Number(y.specialty) - Number(x.specialty)) };
  }

  /** Citas que ya terminaron hace más de 1 hora y siguen «Programada/Confirmada»: alguien debe cerrarlas (asistió / no asistió). El fisioterapeuta ve las suyas; recepción y administración, todas. */
  @Get('unclosed/list') @Perm('appointments', 'view')
  async unclosed(@CurrentUser() u: AuthUser) {
    const scope = ownPhysio(u);
    const rows = await this.repo.createQueryBuilder('a').leftJoinAndSelect('a.patient', 'patient').leftJoinAndSelect('a.treatment', 'treatment').leftJoinAndSelect('a.physiotherapist', 'physiotherapist')
      .where("a.status IN ('scheduled','confirmed')").andWhere("a.endsAt < now() - interval '1 hour'").andWhere(scope ? 'a.physiotherapistId = :scope' : '1=1', { scope }).orderBy('a.endsAt', 'ASC').getMany();
    return { data: rows.map((r) => ({ ...r, lateHours: (Date.now() - new Date(r.endsAt).getTime()) / 3600000 })) };
  }

  /** Otros horarios del MISMO día entre todos los fisioterapeutas libres (los más cercanos a la hora original primero). */
  @Get(':id/proposals') @Perm('absences', 'create')
  async proposals(@Param('id') id: string) {
    const a = (await this.get(id)) as Appointment;
    const m = this.ds.manager; const step = (await m.find(BusinessHours, { take: 1 }))[0]?.intervalMinutes || 30;
    const dur = new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime(); const durMin = Math.round(dur / 60000);
    const { date, minutes: orig } = localParts(a.startsAt); const tname = a.treatment?.name?.toLowerCase(); const now = Date.now();
    const out: { physiotherapistId: string; fullName: string; specialty: boolean; startsAt: string; endsAt: string; diff: number }[] = [];
    for (const p of await m.find(Physiotherapist, { where: { active: true }, order: { fullName: 'ASC' } })) {
      if (p.id === a.physiotherapistId) continue;
      for (let t = 7 * 60; t + durMin <= 21 * 60; t += step) {
        const s = new Date(`${date}T${clockOf(t)}:00-04:00`), e = new Date(+s + dur);
        if (+s <= now) continue;
        try {
          await assertStaffAvailable(m, p.id, s, e); await assertNoOverlap(m, { physiotherapistId: p.id, startsAt: s, endsAt: e, excludeId: id });
          out.push({ physiotherapistId: p.id, fullName: p.fullName, specialty: !!tname && (p.specialties ?? []).some((x) => x.toLowerCase() === tname), startsAt: s.toISOString(), endsAt: e.toISOString(), diff: Math.abs(t - orig) });
        } catch { /* no disponible */ }
      }
    }
    return { data: out.sort((x, y) => x.diff - y.diff || Number(y.specialty) - Number(x.specialty)).slice(0, 8) };
  }

  /** Reserva un horario propuesto (6 h) mientras se consulta al paciente. */
  @Patch(':id/propose') @Perm('absences', 'create')
  async propose(@Param('id') id: string, @Body() b: any) {
    const a = (await this.get(id)) as Appointment;
    if (!['scheduled', 'confirmed'].includes(a.status)) throw new BadRequestException('Solo se puede proponer otro horario para una cita pendiente o confirmada');
    if (!b.physiotherapistId || !b.startsAt) throw new BadRequestException('Indique el fisioterapeuta y el horario propuesto');
    const dur = new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime();
    const s = new Date(b.startsAt), e = new Date(+s + dur);
    if (isNaN(+s)) throw new BadRequestException('Horario inválido');
    await assertStaffAvailable(this.ds.manager, b.physiotherapistId, s, e);
    await assertNoOverlap(this.ds.manager, { physiotherapistId: b.physiotherapistId, startsAt: s, endsAt: e, excludeId: id });
    await this.repo.update(id, { proposal: { physiotherapistId: b.physiotherapistId, startsAt: s.toISOString(), endsAt: e.toISOString(), createdAt: new Date().toISOString() } });
    return this.get(id);
  }

  /** El paciente aceptó: se aplica el horario propuesto (cambia fisioterapeuta y hora) y la cita queda confirmada. */
  @Patch(':id/proposal/accept') @Perm('absences', 'create')
  async acceptProposal(@Param('id') id: string) {
    const a = (await this.get(id)) as Appointment;
    const p = a.proposal; if (!p) throw new BadRequestException('Esta cita no tiene un horario propuesto');
    await assertStaffAvailable(this.ds.manager, p.physiotherapistId, p.startsAt, p.endsAt);
    await assertNoOverlap(this.ds.manager, { physiotherapistId: p.physiotherapistId, startsAt: p.startsAt, endsAt: p.endsAt, excludeId: id });
    await this.repo.update(id, { physiotherapistId: p.physiotherapistId, previousPhysiotherapistId: a.physiotherapistId, startsAt: p.startsAt as any, endsAt: p.endsAt as any, status: 'confirmed', rescheduleHistory: [...(a.rescheduleHistory ?? []), { from: new Date(a.startsAt).toISOString(), to: new Date(p.startsAt).toISOString(), at: new Date().toISOString(), cause: 'absence', ...(await this.physioNames(a.physiotherapistId, p.physiotherapistId)) }], changeReason: 'Ausencia del profesional: el paciente aceptó el nuevo horario', proposal: null });
    return this.get(id);
  }

  /** El paciente no aceptó: se libera el horario reservado (luego se reprograma a otro día o se cancela). */
  @Patch(':id/proposal/clear') @Perm('absences', 'create')
  async clearProposal(@Param('id') id: string) { await this.get(id); await this.repo.update(id, { proposal: null }); return this.get(id); }

  /** Recepción/administración pasan la cita a otro fisioterapeuta (sin pedir confirmación al paciente; avisarle es opcional). */
  @Patch(':id/reassign') @Perm('absences', 'create')
  async reassign(@Param('id') id: string, @Body() b: any) {
    const a = (await this.get(id)) as Appointment;
    if (!['scheduled', 'confirmed'].includes(a.status)) throw new BadRequestException('Solo se puede cambiar de fisioterapeuta una cita pendiente o confirmada');
    if (!b.physiotherapistId || b.physiotherapistId === a.physiotherapistId) throw new BadRequestException('Elija otro fisioterapeuta');
    const np = await this.ds.manager.findOne(Physiotherapist, { where: { id: b.physiotherapistId, active: true } });
    if (!np) throw new BadRequestException('Fisioterapeuta no encontrado o inactivo');
    await assertStaffAvailable(this.ds.manager, np.id, a.startsAt, a.endsAt);
    await assertNoOverlap(this.ds.manager, { physiotherapistId: np.id, startsAt: a.startsAt, endsAt: a.endsAt, excludeId: id });
    const reason = typeof b.reason === 'string' && b.reason.trim() ? b.reason.trim().slice(0, 255) : 'Cambio de fisioterapeuta';
    await this.repo.update(id, { physiotherapistId: np.id, previousPhysiotherapistId: a.physiotherapistId, changeReason: reason, proposal: null });
    return this.get(id);
  }
}

/* ───────────────────────── SESIONES (con descuento de inventario) ───────────────────────── */

export class SessionsController extends CrudController('sessions', Session, {
  module: 'sessions', relations: ['patient', 'treatment', 'physiotherapist', 'products', 'products.product'],
  filters: ['patientId', 'physiotherapistId', 'treatmentId', 'patientTreatmentId'], dateField: 'sessionAt', order: { sessionAt: 'DESC' },
  exclude: ['create', 'delete'],
  prepare: (b) => { for (const k of ['patientId', 'patientTreatmentId', 'treatmentId', 'physiotherapistId', 'sessionNumber', 'appointmentId', 'products']) delete b[k]; return b; },
}) {
  @Inject(DataSource) ds: DataSource;
  @Inject(InventoryService) inv: InventoryService;
  @Inject(SalesService) sales: SalesService;

  /**
   * Avisos antes de registrar una sesión (no bloquean): paquete vencido, saldo pendiente y consentimiento.
   * También devuelve el precio de la sesión suelta del tratamiento de la cita.
   */
  @Get('meta/precheck') @Perm('sessions', 'create')
  async precheck(@Query() q: any) {
    const UUID = /^[0-9a-f-]{36}$/i;
    if (!UUID.test(q.patientId ?? '')) throw new BadRequestException('patientId es obligatorio');
    const m = this.ds.manager; const warnings: { kind: string; text: string }[] = [];
    if (UUID.test(q.patientTreatmentId ?? '')) {
      const pt = await m.findOne(PatientTreatment, { where: { id: q.patientTreatmentId, patientId: q.patientId } });
      if (pt?.expiresAt && String(pt.expiresAt).slice(0, 10) < today()) warnings.push({ kind: 'expired', text: `El paquete venció el ${String(pt.expiresAt).slice(0, 10).split('-').reverse().join('/')}. Puede atender, pero avise a recepción para renovar o prorrogar.` });
    }
    const [{ debt }] = await m.query(`SELECT COALESCE(SUM(saldo),0)::float debt FROM notas_venta WHERE paciente_id = $1 AND estado <> 'cancelled' AND saldo > 0`, [q.patientId]);
    if (debt > 0.004) warnings.push({ kind: 'debt', text: `El paciente tiene un saldo pendiente de pago. Avise a recepción para el cobro.` });
    // El consentimiento pertenece a la compra (tratamiento o paquete) de la sesión, no al paciente en general
    const consents = await m.find(InformedConsent, { where: { patientId: q.patientId } });
    const pt = UUID.test(q.patientTreatmentId ?? '') ? await m.findOne(PatientTreatment, { where: { id: q.patientTreatmentId, patientId: q.patientId } }) : null;
    if (pt) {
      const key = pt.saleNoteId ?? `pt:${pt.id}`;
      const mine = consents.filter((x) => x.purchaseKey === key);
      const legacy = consents.some((x) => !x.purchaseKey && x.status === 'signed' && x.treatmentId === pt.treatmentId);   // consentimientos anteriores, sin compra asociada
      if (!legacy && !mine.some((x) => x.status === 'signed')) warnings.push({ kind: 'consent', text: 'Esta compra aún no tiene el consentimiento informado adjuntado. Puede adjuntarlo desde el ícono de documento en Tratamientos.' });
    } else if (!consents.some((x) => x.status === 'signed')) warnings.push({ kind: 'consent', text: consents.length ? 'El consentimiento informado está pendiente de firma.' : 'El paciente no tiene consentimiento informado registrado.' });
    let loose: { treatmentId: string; name: string; price: number } | null = null;
    if (UUID.test(q.treatmentId ?? '')) { const t = await m.findOneBy(Treatment, { id: q.treatmentId }); if (t) loose = { treatmentId: t.id, name: t.name, price: Number(t.price) }; }
    return { warnings, loose };
  }

  /** La fisioterapeuta avisa que un envase se está agotando: queda como alerta para el administrador hasta que se registre la reposición */
  @Post('meta/running-low') @Perm('sessions', 'create')
  async runningLow(@Body() b: any, @CurrentUser() u: AuthUser) {
    const pr = await this.ds.getRepository(Product).findOneBy({ id: String(b.productId ?? '') });
    if (!pr) throw new NotFoundException('Producto no encontrado');
    const by = [u.fullName, String(b.treatment ?? '').trim()].filter(Boolean).join(' · ').slice(0, 200);
    await this.ds.query(`UPDATE productos SET aviso_agotarse_el = COALESCE(aviso_agotarse_el, now()), aviso_agotarse_por = COALESCE(aviso_agotarse_por, $2) WHERE id = $1`, [pr.id, by]);
    return { ok: true };
  }

  /** La fisioterapeuta usó un producto que no está en el inventario: se crea «pendiente de completar» (sin stock) y se registra en la sesión sin descontar. */
  @Post('meta/new-product') @Perm('sessions', 'create')
  newProduct(@Body() b: any) {
    const name = String(b.name ?? '').trim().replace(/\s+/g, ' '); const unit = String(b.unit ?? '').trim().slice(0, 20) || 'unidad';
    if (name.length < 2) throw new BadRequestException('Escriba el nombre del producto');
    return this.ds.transaction(async (m) => {
      const dup = await m.createQueryBuilder(Product, 'p').where('LOWER(p.name) = LOWER(:n)', { n: name }).getOne();
      if (dup) throw new BadRequestException(`«${dup.name}» ya existe en el inventario: agréguelo de la lista`);
      const body: any = { name, unit, sessionUse: true, forSale: false, active: true, pendingReview: true, minStock: 0 };
      await catalogCode(body, 'create', m, 'secuencia_codigo_producto', 'PRD');
      const saved = await m.save(m.create(Product, body));
      return { id: saved.id, name: saved.name, unit: saved.unit, code: saved.code, currentStock: 0, sessionUse: true, forSale: false, salePrice: null, pendingReview: true, batches: [] };
    });
  }

  /** Productos disponibles para registrar en una sesión: lo puede ver quien registra sesiones aunque no tenga acceso al módulo Inventario. */
  @Get('meta/products') @Perm('sessions', 'create')
  sessionProducts() {
    return Promise.all([
      this.ds.getRepository(Product).find({ where: { active: true } as any, order: { name: 'ASC' }, select: ['id', 'name', 'unit', 'currentStock', 'photoAt', 'sessionUse', 'forSale', 'salePrice', 'pendingReview', 'usageMode', 'runningLowAt'] as any }),
      // lotes con existencia y sin vencer, para poder indicar de cuál se usó
      this.ds.getRepository(ProductBatch).createQueryBuilder('b').where('b.quantity > 0 AND (b.expiresAt IS NULL OR b.expiresAt >= :d)', { d: today() }).orderBy('b.expiresAt', 'ASC', 'NULLS LAST').getMany(),
    ]).then(([products, batches]) => ({ data: products.map((p: any) => ({ ...p, batches: batches.filter((b) => b.productId === p.id).map((b) => ({ id: b.id, lotCode: b.lotCode, expiresAt: b.expiresAt, quantity: Number(b.quantity) })) })) }));
  }

  @Post() @Perm('sessions', 'create')
  register(@Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      if (!b.patientId) throw new BadRequestException('patientId es obligatorio');
      if (!b.physiotherapistId) throw new BadRequestException('Debe indicar el fisioterapeuta que atendió la sesión');
      let pt: PatientTreatment | null = null;
      if (b.patientTreatmentId) {
        pt = await m.findOne(PatientTreatment, { where: { id: b.patientTreatmentId, patientId: b.patientId }, lock: { mode: 'pessimistic_write' } });
        if (!pt) throw new NotFoundException('Tratamiento del paciente no encontrado');
        if (pt.status === 'cancelled') throw new BadRequestException('Este tratamiento fue anulado');
        if (pt.status === 'suspended') throw new BadRequestException('El tratamiento está suspendido');
        if (pt.usedSessions >= pt.totalSessions) throw new BadRequestException('Sesiones agotadas: renueve o adquiera un nuevo paquete');
        // La última sesión de un paquete no se puede registrar mientras quede saldo: primero se cobra el total y recién se cierra
        if (pt.saleNoteId) {
          const note = await m.findOneBy(SaleNote, { id: pt.saleNoteId });
          if (note && note.status !== 'cancelled' && Number(note.balance) > 0.004) {
            const rows = await m.find(PatientTreatment, { where: { saleNoteId: pt.saleNoteId } as any });
            const live = rows.filter((r) => r.status !== 'cancelled');
            const left = live.reduce((n, r) => n + Math.max(0, r.totalSessions - r.usedSessions), 0);
            const ap = b.appointmentId ? await m.findOne(Appointment, { where: { id: b.appointmentId, patientId: b.patientId } }) : null;
            const extra = (ap?.services ?? []).filter((x: any) => x.id !== pt!.treatmentId && live.some((r) => r.id === x.ptId && r.usedSessions < r.totalSessions)).length;
            if (left <= 1 + extra) throw new BadRequestException(`Esta es la última sesión del paquete y aún tiene un saldo pendiente de Bs. ${Number(note.balance).toFixed(2).replace('.', ',')}. Registre primero el cobro del saldo (Pagos → Abonar) y luego la sesión.`);
          }
        }
      }
      // VENTA DE PRODUCTOS durante la sesión: solo los marcados «a la venta», al precio del catálogo y con stock suficiente
      const saleLines: { description: string; quantity: number; unitPrice: number; productId: string }[] = [];
      for (const it of Array.isArray(b.sale) ? b.sale : []) {
        const qty = Number(it?.quantity);
        if (!it?.productId || !(qty > 0)) continue;
        const pr = await m.findOneBy(Product, { id: it.productId });
        if (!pr || !pr.active) throw new BadRequestException('Uno de los productos a vender no existe o está inactivo');
        if (!pr.forSale || !(Number(pr.salePrice) > 0)) throw new BadRequestException(`«${pr.name}» es de uso profesional y no está a la venta`);
        if (Number(pr.currentStock) < qty) throw new BadRequestException(`No hay stock suficiente de «${pr.name}»: quedan ${pr.currentStock} ${pr.unit}`);
        saleLines.push({ description: pr.name, quantity: qty, unitPrice: Number(pr.salePrice), productId: pr.id });
      }
      const canCharge = u.role === 'Administrador' || !!u.permissions?.sales?.includes('create');
      const advance = canCharge && b.payment && Number(b.payment.amount) > 0 ? b.payment : undefined;
      let looseNote: SaleNote | null = null;
      if (!pt && b.loose) {
        // SESIÓN SUELTA: el paciente no tiene paquete → se crea una compra de 1 sesión al precio del tratamiento y su recibo de pago.
        const t = b.treatmentId ? await m.findOneBy(Treatment, { id: b.treatmentId }) : null;
        if (!t) throw new BadRequestException('Indique el tratamiento de la sesión suelta');
        const day = today(); const exp = new Date(day); exp.setDate(exp.getDate() + 30);
        pt = await m.save(m.create(PatientTreatment, { patientId: b.patientId, treatmentId: t.id, packageId: null, promotionId: null, totalSessions: 1, usedSessions: 0, status: 'active', startDate: day, expiresAt: exp.toISOString().slice(0, 10), price: Number(t.price), notes: 'Sesión suelta' } as any));
        // Solo quien tiene permiso de cobro puede registrar el pago aquí; si no, queda pendiente para recepción.
        // Si además compra productos, van en la MISMA nota: una sola boleta con la sesión y lo que se llevó.
        const concept = `Sesión suelta: ${t.name}`;
        looseNote = await this.sales.create(m, { patientId: b.patientId, concept: saleLines.length ? `${concept} + productos` : concept, items: [{ description: concept, quantity: 1, unitPrice: Number(t.price) }, ...saleLines], userId: u.id, advance });
        await m.update(PatientTreatment, { id: pt.id }, { saleNoteId: looseNote.id }); pt.saleNoteId = looseNote.id;
      }
      if (!pt) throw new BadRequestException('Elija un tratamiento del paciente con sesiones disponibles o registre una sesión suelta');
      // Sesión de un paquete + compra de productos → recibo de pago propia solo con los productos
      if (!looseNote && saleLines.length) looseNote = await this.sales.create(m, { patientId: b.patientId, concept: saleLines.length === 1 ? `Venta: ${saleLines[0].description}` : `Venta de ${saleLines.length} productos`, items: saleLines, userId: u.id, advance });
      const treatmentId = pt.treatmentId;
      const session = await m.save(m.create(Session, {
        patientId: b.patientId, patientTreatmentId: pt?.id ?? null, treatmentId, physiotherapistId: b.physiotherapistId,
        appointmentId: b.appointmentId ?? null, sessionAt: b.sessionAt ? new Date(b.sessionAt) : new Date(),
        sessionNumber: pt ? pt.usedSessions + 1 : null, observations: b.observations, recommendations: b.recommendations, evolution: b.evolution,
        zones: String(b.zones ?? '').trim().slice(0, 300) || null, technique: String(b.technique ?? '').trim() || null, consentChecked: !!b.consentChecked, healthChecked: !!b.healthChecked,
      } as any));
      if (pt) {
        pt.usedSessions += 1;
        pt.status = pt.usedSessions >= pt.totalSessions ? 'finished' : 'in_progress';
        await m.save(pt);
      }
      await this.addSessionProducts(m, session.id, b.products ?? [], u.id);
      // CONTROL de la sesión (opcional, en cualquier sesión incluida la 1ª): medidas, fotos y observaciones ligadas a esta compra y a esta sesión
      let control: any = null;
      const cb = b.control;
      if (cb && typeof cb === 'object') {
        const MK = ['weight', 'height', 'waist', 'abdomen', 'hip', 'arms', 'legs'] as const;
        const has = MK.some((k) => cb[k] !== undefined && cb[k] !== null && cb[k] !== '') || Object.keys(cb.extra ?? {}).length || String(cb.notes ?? '').trim() || Object.keys(cb.photos ?? {}).length;
        if (has) {
          const RANGE: Record<string, [number, number, string]> = { weight: [1, 400, 'El peso'], height: [50, 250, 'La estatura (en cm)'], waist: [1, 300, 'La cintura'], abdomen: [1, 300, 'El abdomen'], hip: [1, 300, 'La cadera'], arms: [1, 150, 'Los brazos'], legs: [1, 200, 'Las piernas'] };
          const v: any = {};
          for (const k of MK) {
            if (cb[k] === undefined || cb[k] === null || cb[k] === '') { v[k] = null; continue; }
            const n = Number(String(cb[k]).replace(',', '.')); const [lo, hi, label] = RANGE[k];
            if (!Number.isFinite(n) || n < lo || n > hi) throw new BadRequestException(`Control: ${label} debe estar entre ${lo} y ${hi}.`);
            v[k] = Math.round(n * 100) / 100;
          }
          if (!v.height) { const last = await m.findOne(BodyMeasurement, { where: { patientId: b.patientId } as any, order: { measuredOn: 'DESC', createdAt: 'DESC' } }); if (last?.height) v.height = last.height; }
          const extra: Record<string, number> = {};
          for (const [k, x] of Object.entries(cb.extra ?? {}).slice(0, 20)) { const n = Number(x); if (/^[^\n]{1,40}$/.test(k) && Number.isFinite(n) && n > 0 && n <= 300) extra[k] = n; }
          const ph: Record<string, string> = {};
          for (const [k, x] of Object.entries(cb.photos ?? {}).slice(0, 12)) if (/^[\w-]{1,40}$/.test(k) && /^[0-9a-f-]{36}$/i.test(String(x))) ph[k] = String(x);
          const bmi = v.weight && v.height ? Math.round((v.weight / Math.pow(v.height / 100, 2)) * 100) / 100 : null;
          control = await m.save(m.create(BodyMeasurement, { patientId: b.patientId, measuredOn: todayLocalStr(), ...v, bmi, extra, photos: ph, notes: String(cb.notes ?? '').trim().slice(0, 1000) || null,
            saleNoteId: pt?.saleNoteId ?? null, sessionId: session.id, kind: 'control' } as any));
        }
      }
      // Lo vendido sale del inventario ligado a el recibo de pago (si la nota se anula, vuelve al stock)
      for (const it of saleLines) await this.inv.consume(m, { productId: it.productId, quantity: it.quantity, reason: `Venta ${(looseNote as any).number}`, saleNoteId: looseNote!.id, userId: u.id });
      // Cita con varios tratamientos: también se descuenta 1 sesión de cada uno de los otros tratamientos marcados
      const extraDone: string[] = []; const extraSkipped: string[] = [];
      if (b.appointmentId) {
        const ap = await m.findOne(Appointment, { where: { id: b.appointmentId, patientId: b.patientId } });
        for (const sv of (ap?.services ?? []).filter((x) => x.id !== treatmentId)) {
          const cands = await m.find(PatientTreatment, { where: { patientId: b.patientId, treatmentId: sv.id, status: In(['active', 'in_progress']) }, order: { createdAt: 'ASC' }, lock: { mode: 'pessimistic_write' } });
          const ept = cands.find((x) => x.id === sv.ptId && x.usedSessions < x.totalSessions) ?? cands.find((x) => x.usedSessions < x.totalSessions);
          if (!ept) { extraSkipped.push(sv.name); continue; }
          await m.save(m.create(Session, {
            patientId: b.patientId, patientTreatmentId: ept.id, treatmentId: sv.id, physiotherapistId: b.physiotherapistId,
            appointmentId: b.appointmentId, sessionAt: session.sessionAt, sessionNumber: ept.usedSessions + 1,
            observations: b.observations, recommendations: b.recommendations, evolution: b.evolution,
            zones: String(b.zones ?? '').trim().slice(0, 300) || null, technique: String(b.technique ?? '').trim() || null, consentChecked: !!b.consentChecked, healthChecked: !!b.healthChecked,
          } as any));
          ept.usedSessions += 1; ept.status = ept.usedSessions >= ept.totalSessions ? 'finished' : 'in_progress'; await m.save(ept);
          extraDone.push(sv.name);
        }
      }
      if (b.appointmentId) await m.update(Appointment, { id: b.appointmentId }, { status: 'attended' });
      const saved = await m.findOne(Session, { where: { id: session.id }, relations: ['patient', 'treatment', 'physiotherapist', 'products', 'products.product'] });
      return { ...saved, ...(control ? { control: { id: control.id } } : {}), ...(looseNote ? { saleNote: { id: looseNote.id, number: (looseNote as any).number, total: (looseNote as any).total, balance: (looseNote as any).balance } } : {}), extraDone, extraSkipped };
    });
  }

  /** Registra los productos usados en una sesión (descuenta del inventario los de consumo por unidad). */
  private async addSessionProducts(m: EntityManager, sessionId: string, list: any[], userId: string) {
      for (const p of (list ?? []).filter((x: any) => x.productId && Number(x.quantity) > 0)) {
        const pr = await m.findOneBy(Product, { id: p.productId });
        if (pr && pr.sessionUse === false) throw new BadRequestException(`«${pr.name}» es solo para la venta: regístrelo en «Venta de productos al paciente»`);
        if (pr && isPartialProduct(pr)) {   // crema, aceite, gel…: consumo parcial, solo queda registrado que se usó (el envase se repone con el aviso de «se está agotando»)
          await m.save(m.create(SessionProduct, { sessionId: sessionId, productId: p.productId, batchId: null as any, quantity: 1, notes: [String(p.notes ?? '').trim(), 'Consumo parcial'].filter(Boolean).join(' · ').slice(0, 300) }));
          continue;
        }
        if (pr?.pendingReview) {   // producto aún sin stock en el inventario: queda registrado en la sesión, sin descontar
          await m.save(m.create(SessionProduct, { sessionId: sessionId, productId: p.productId, batchId: null as any, quantity: Number(p.quantity), notes: [String(p.notes ?? '').trim(), 'Pendiente de completar en inventario'].filter(Boolean).join(' · ').slice(0, 300) }));
          continue;
        }
        const used = await this.inv.consume(m, { productId: p.productId, quantity: Number(p.quantity), batchId: p.batchId || undefined, reason: 'Uso en sesión', sessionId: sessionId, userId });
        for (const x of used) await m.save(m.create(SessionProduct, { sessionId: sessionId, productId: p.productId, batchId: x.batchId, quantity: x.quantity, notes: String(p.notes ?? '').trim().slice(0, 300) || null }));
      }
  }

  /** Solo el administrador: cambia los productos de una sesión ya registrada. Repone al inventario lo anterior y descuenta lo nuevo. */
  @Put(':id/products') @Perm('sessions', 'edit')
  editProducts(@Param('id') id: string, @Body() b: any, @CurrentUser() u: AuthUser) {
    if (!ctx_isAdmin(u)) throw new ForbiddenException('Solo el administrador puede cambiar los productos de una sesión ya registrada');
    return this.ds.transaction(async (m) => {
      const s = await m.findOne(Session, { where: { id }, relations: ['products'] });
      if (!s) throw new NotFoundException('Sesión no encontrada');
      for (const sp of s.products) {
        if (sp.batchId) {
          await m.query(`UPDATE lotes_producto SET cantidad = cantidad + $1 WHERE id=$2`, [sp.quantity, sp.batchId]);
          await m.save(m.create(StockMovement, { productId: sp.productId, batchId: sp.batchId, type: 'in', quantity: sp.quantity, reason: 'Reversión por edición de productos de la sesión', sessionId: id, userId: u.id, unitCost: (await m.findOneBy(ProductBatch, { id: sp.batchId }))?.unitCost ?? null } as any));
          await this.inv.refreshStock(m, sp.productId);
        }
      }
      if (s.products.length) await m.remove(s.products);
      await this.addSessionProducts(m, id, Array.isArray(b?.products) ? b.products : [], u.id);
      return m.findOne(Session, { where: { id }, relations: ['patient', 'treatment', 'physiotherapist', 'products', 'products.product'] });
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
          if (pt.status !== 'suspended' && pt.status !== 'cancelled') pt.status = pt.usedSessions === 0 ? 'active' : 'in_progress';
          await m.save(pt);
        }
      }
      for (const sp of s.products) {
        if (sp.batchId) {
          await m.query(`UPDATE lotes_producto SET cantidad = cantidad + $1 WHERE id=$2`, [sp.quantity, sp.batchId]);
          await m.save(m.create(StockMovement, { productId: sp.productId, batchId: sp.batchId, type: 'in', quantity: sp.quantity, reason: 'Reversión por anulación de sesión', sessionId: id, userId: u.id, unitCost: (await m.findOneBy(ProductBatch, { id: sp.batchId } as any))?.unitCost ?? null }));
          await this.inv.refreshStock(m, sp.productId);
        }
      }
      await m.remove(s);
      return { ok: true };
    });
  }
}

/* ───────────────────────── INVENTARIO ───────────────────────── */

export class ProductCategoriesController extends CrudController('product-categories', ProductCategory, {
  module: 'inventory', search: ['name', 'code'], codeSearch: { field: 'code', prefix: 'CPR', pad: 4 }, filters: ['active'], order: { name: 'ASC' },
  prepare: async (b, { mode, manager }) => {
    if ('name' in b) { b.name = String(b.name ?? '').trim(); if (!b.name) throw new BadRequestException('Escriba el nombre de la categoría'); }
    await catalogCode(b, mode, manager, 'secuencia_codigo_cat_producto', 'CPR'); return b;
  },
  beforeRemove: async (row, { manager }) => {
    const n = await manager.count(Product, { where: { categoryId: row.id } as any });
    if (n) throw new BadRequestException(`No se puede eliminar: ${n} producto(s) usan esta categoría. Desactívela o cambie la categoría de esos productos.`);
  },
}) {}

export class ProductsController extends CrudController('products', Product, {
  module: 'inventory', search: ['name', 'code'], codeSearch: { field: 'code', prefix: 'PRD', pad: 4 }, filters: ['active', 'forSale', 'sessionUse', 'categoryId'], relations: ['batches', 'category'], order: { name: 'ASC' },
  prepare: async (b, { mode, existing, manager }) => {
    delete b.runningLowAt; delete b.runningLowBy;
    delete b.pendingReview; if (mode === 'update' && existing?.pendingReview) b.pendingReview = false;   // al completarlo el administrador deja de estar pendiente
    delete b.currentStock; delete b.lotCounter; delete b.photoAt; delete b.photoFile; delete b.sku; delete b.legacyCategory; delete b.category;   // el stock solo cambia con movimientos; la foto, por su endpoint
    await catalogCode(b, mode, manager, 'secuencia_codigo_producto', 'PRD');
    if ('categoryId' in b) {
      b.categoryId = b.categoryId || null;
      if (b.categoryId && !(await manager.findOneBy(ProductCategory, { id: b.categoryId }))) throw new BadRequestException('La categoría elegida no existe');
    }
    if ('salePrice' in b) b.salePrice = b.salePrice === '' || b.salePrice == null ? null : Number(b.salePrice);
    if (b.forSale && !(Number(b.salePrice) > 0)) throw new BadRequestException('Un producto a la venta necesita un precio de venta mayor a 0');
    // Todo producto sirve para algo: uso del profesional en sesiones, venta al paciente, o ambos
    const sale = 'forSale' in b ? !!b.forSale : !!existing?.forSale, ses = 'sessionUse' in b ? !!b.sessionUse : existing?.sessionUse ?? true;
    if (!sale && !ses) throw new BadRequestException('Indique para qué es el producto: uso en sesiones, venta al paciente o ambos');
    return b;
  },
}) {}

const todayLocalStr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());

const legacyKeys: Record<string, 1> = { chronicConditions: 1, allergies: 1, medications: 1, surgeries: 1, contraindications: 1, observations: 1 };
type Sec = { ans: 'yes' | 'no' | 'unk' | null; items: any[]; text: string; note: string };
/** Limpia lo que llega del formulario de antecedentes: respuestas válidas, textos acotados y sin filas vacías */
function cleanDetails(d: any) {
  const str = (x: any, n = 200) => String(x ?? '').trim().replace(/\s+/g, ' ').slice(0, n);
  const sections: Record<string, Sec> = {};
  for (const [k, v] of Object.entries<any>(d.sections ?? {})) {
    if (!/^[a-z_]{2,30}$/.test(k) || !v || typeof v !== 'object') continue;
    const ans = ['yes', 'no', 'unk'].includes(v.ans) ? v.ans : null;
    const items = (Array.isArray(v.items) ? v.items : []).slice(0, 40).map((x: any) => typeof x === 'string' ? str(x) : { a: str(x?.a), b: str(x?.b) }).filter((x: any) => (typeof x === 'string' ? x : x.a));
    sections[k] = { ans, items: ans === 'yes' ? items : [], text: ans === 'yes' ? str(v.text, 1000) : '', note: ans === 'yes' ? str(v.note, 300) : '' };
  }
  // Estilo de vida: campos sueltos (opciones y cantidades) con claves y valores acotados
  const life: Record<string, string> = {};
  for (const [k, v] of Object.entries<any>(d.life ?? {})) { if (/^[a-zA-Z]{2,20}$/.test(k) && (typeof v === 'string' || typeof v === 'number')) { const x = String(v).trim().slice(0, /note/i.test(k) ? 2000 : 60); if (x) life[k] = x; } }
  return { sections, observations: String(d.observations ?? '').trim().slice(0, 2000), life };
}
const itemText = (x: any) => (typeof x === 'string' ? x : [x.a, x.b].filter(Boolean).join(' '));
function summarize(s: Sec) {
  if (!s || !s.ans) return '';
  if (s.ans === 'no') return 'No refiere';
  if (s.ans === 'unk') return 'No sabe';
  return [...s.items.map(itemText), s.text, s.note && `(${s.note})`].filter(Boolean).join(', ') || 'Sí (sin detalle)';
}
/** Columnas de texto que usan las alertas, el perfil y la sesión: se derivan de las respuestas estructuradas */
function legacyFromDetails(d: { sections: Record<string, Sec>; observations: string }) {
  const g = (k: string) => d.sections[k];
  const list = (s: Sec | undefined, sep: string, none: string) => !s || !s.ans || s.ans === 'unk' ? null : s.ans === 'no' ? none : (s.items.map((x: any) => typeof x === 'string' ? x : x.b && k2(x) ? `${x.a} (${x.b})` : x.a).join(sep) || null);
  const k2 = (x: any) => !!x.b;
  const r = g('restrictions');
  return {
    chronicConditions: list(g('chronic'), '\n', 'Ninguna'),
    allergies: list(g('allergies'), ', ', 'Sin alergias conocidas'),
    medications: list(g('medications'), ', ', 'No toma medicamentos'),
    surgeries: list(g('surgeries'), ', ', 'Ninguna'),
    contraindications: !r || !r.ans || r.ans === 'unk' ? null : r.ans === 'no' ? 'Ninguna' : r.text || null,
    observations: d.observations || null,
  };
}

/** Consumo parcial (crema, aceite, gel, envases): no se descuenta por sesión. Si el producto no lo indica, se deduce de la unidad. */
export const isPartialProduct = (p: { usageMode?: string | null; unit?: string | null }) =>
  p.usageMode ? p.usageMode === 'partial' : /^(ml|l|lt|lts|litros?|cc|g|gr|grs|gramos?|kg|mg|oz|onzas?|frascos?|envases?|potes?|tubos?|botellas?|botes?|galones?)\.?$/i.test(String(p.unit ?? '').trim());

@Controller('inventory')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InventoryController {
  constructor(private ds: DataSource, private inv: InventoryService) {}

  /** Proveedores ya usados en ingresos (para sugerirlos al escribir) */
  @Get('suppliers') @Perm('inventory', 'view')
  async suppliers() {
    const rows = await this.ds.query(`SELECT proveedor name FROM movimientos_inventario WHERE tipo = 'in' AND proveedor IS NOT NULL AND btrim(proveedor) <> '' GROUP BY proveedor ORDER BY MAX("createdAt") DESC LIMIT 100`);
    return { data: rows.map((r: any) => r.name) };
  }

  @Get('movements') @Perm('inventory', 'view')
  async movements(@Query() q: any) {
    const where: any = {};
    if (q.productId) where.productId = q.productId;
    if (q.type) where.type = q.type;
    if (q.batchId) where.batchId = q.batchId;
    const limit = Math.min(500, parseInt(q.limit) || 100);
    const [rows, total] = await this.ds.getRepository(StockMovement).findAndCount({ where, relations: ['product', 'batch'], order: { createdAt: q.order === 'asc' ? 'ASC' : 'DESC' }, take: limit });
    // Responsable de cada movimiento
    const ids = [...new Set(rows.map((r) => r.userId).filter(Boolean))];
    const users = ids.length ? await this.ds.getRepository(User).find({ where: { id: In(ids) } as any, select: ['id', 'fullName'] as any }) : [];
    const nameOf = new Map(users.map((u) => [u.id, u.fullName]));
    return { data: rows.map((r) => ({ ...r, userName: r.userId ? nameOf.get(r.userId) ?? null : null })), total };
  }

  /** Consumo de productos en sesiones: por producto y por fisioterapeuta (cuánto usó cada una). */
  /**
   * Resumen real del mes en curso, calculado desde los movimientos de inventario y los recibos de pago:
   * cuánto de cada producto se usó en sesiones y cuánto se vendió (descontando anulaciones).
   */
  @Get('stats') @Perm('inventory', 'view')
  async stats(@Query('month') month?: string) {
    // Mes elegido (YYYY-MM); por defecto el mes en curso en La Paz
    const ym = /^\d{4}-\d{2}$/.test(month ?? '') ? month! : todayLocalStr().slice(0, 7);
    const from = `${ym}-01`;
    const [y, mo] = ym.split('-').map(Number);
    const to = new Date(Date.UTC(mo === 12 ? y + 1 : y, mo === 12 ? 0 : mo, 1)).toISOString().slice(0, 10);
    const inMonth = `(m."createdAt" AT TIME ZONE 'America/La_Paz')::date >= $1::date AND (m."createdAt" AT TIME ZONE 'America/La_Paz')::date < $2::date`;
    const sign = `CASE WHEN m.tipo = 'out' THEN m.cantidad WHEN m.tipo = 'in' THEN -m.cantidad ELSE 0 END`;
    const cost = `COALESCE(m.costo_unitario, l.costo_unitario)`;
    const [rows, sales, cats, stock, losses] = await Promise.all([
      // unidades y costo de lo usado en sesiones y de lo vendido (neto de anulaciones)
      this.ds.query(`SELECT m.producto_id id,
          COALESCE(SUM(${sign}) FILTER (WHERE m.sesion_id IS NOT NULL), 0)::float used,
          COALESCE(SUM(${sign}) FILTER (WHERE m.nota_venta_id IS NOT NULL), 0)::float sold,
          COALESCE(SUM(${sign} * ${cost}) FILTER (WHERE m.sesion_id IS NOT NULL), 0)::float "usedCost",
          COALESCE(SUM(${sign}) FILTER (WHERE m.sesion_id IS NOT NULL AND ${cost} IS NOT NULL), 0)::float "usedCosted",
          COALESCE(SUM(${sign} * ${cost}) FILTER (WHERE m.nota_venta_id IS NOT NULL), 0)::float "soldCost",
          COALESCE(SUM(${sign}) FILTER (WHERE m.nota_venta_id IS NOT NULL AND ${cost} IS NOT NULL), 0)::float "soldCosted"
        FROM movimientos_inventario m LEFT JOIN lotes_producto l ON l.id = m.lote_id
        WHERE ${inMonth} AND (m.sesion_id IS NOT NULL OR m.nota_venta_id IS NOT NULL) GROUP BY 1`, [from, to]),
      // dinero vendido por producto (notas no anuladas del mes)
      this.ds.query(`SELECT i->>'productId' id, COALESCE(SUM((i->>'quantity')::numeric * (i->>'unitPrice')::numeric), 0)::float amount, COALESCE(SUM((i->>'quantity')::numeric), 0)::float units
        FROM notas_venta nv, jsonb_array_elements(nv.items) i
        WHERE nv.estado <> 'cancelled' AND i ? 'productId' AND nv.vendida_el >= $1::date AND nv.vendida_el < $2::date GROUP BY 1`, [from, to]),
      this.ds.query(`SELECT c.id, c.nombre name FROM categorias_producto c WHERE c.activo ORDER BY c.nombre`),
      // valor actual del stock a costo y costo promedio por producto (solo lotes con costo)
      this.ds.query(`SELECT p.id,
          COALESCE(SUM(l.cantidad * l.costo_unitario) FILTER (WHERE l.costo_unitario IS NOT NULL), 0)::float value,
          COALESCE(SUM(l.cantidad) FILTER (WHERE l.costo_unitario IS NOT NULL), 0)::float "costedQty",
          COALESCE(SUM(l.cantidad) FILTER (WHERE l.costo_unitario IS NULL), 0)::float "noCostQty",
          (SELECT l2.costo_unitario FROM lotes_producto l2 WHERE l2.producto_id = p.id AND l2.costo_unitario IS NOT NULL ORDER BY l2."createdAt" DESC LIMIT 1)::float "lastCost"
        FROM productos p LEFT JOIN lotes_producto l ON l.producto_id = p.id AND l.cantidad > 0 GROUP BY p.id`),
      // pérdidas del mes: bajas por vencimiento, salidas manuales y ajustes a la baja
      this.ds.query(`SELECT COALESCE(SUM(CASE WHEN m.tipo = 'out' THEN m.cantidad WHEN m.tipo = 'adjust' AND m.cantidad < 0 THEN -m.cantidad ELSE 0 END * ${cost}), 0)::float loss,
          COUNT(*) FILTER (WHERE (m.tipo = 'out' OR (m.tipo = 'adjust' AND m.cantidad < 0)) AND ${cost} IS NULL)::int "noCost"
        FROM movimientos_inventario m LEFT JOIN lotes_producto l ON l.id = m.lote_id
        WHERE ${inMonth} AND m.sesion_id IS NULL AND m.nota_venta_id IS NULL AND (m.tipo = 'out' OR (m.tipo = 'adjust' AND m.cantidad < 0))`, [from, to]),
    ]);
    const money = new Map(sales.map((r: any) => [r.id, r]));
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const byProduct: Record<string, any> = {};
    const base = (id: string) => (byProduct[id] ??= { used: 0, sold: 0, soldAmount: 0, usedCost: 0, soldCost: 0, profit: null, margin: null });
    for (const r of rows) {
      const e = base(r.id);
      e.used = Math.max(0, r.used); e.sold = Math.max(0, r.sold);
      e.usedCost = r2(Math.max(0, r.usedCost)); e.soldCost = r2(Math.max(0, r.soldCost));
      const mon: any = money.get(r.id);
      e.soldAmount = mon ? r2(mon.amount) : 0;
      // ganancia solo sobre las unidades vendidas que tienen costo conocido
      if (e.sold > 0 && r.soldCosted > 0) {
        const revenue = e.soldAmount * Math.min(1, r.soldCosted / e.sold);
        e.profit = r2(revenue - e.soldCost); e.margin = revenue > 0 ? Math.round(((revenue - e.soldCost) / revenue) * 1000) / 10 : null;
      }
      e.partialCost = e.sold > 0 && r.soldCosted < e.sold;
    }
    for (const r of stock) {
      const e = base(r.id);
      e.stockValue = r2(r.value);
      e.avgCost = r.costedQty > 0 ? Math.round((r.value / r.costedQty) * 100) / 100 : r.lastCost != null ? Math.round(r.lastCost * 100) / 100 : null;
      e.noCostQty = r.noCostQty;
    }
    const tot = (f: (e: any) => number) => r2(Object.values(byProduct).reduce((a: number, e: any) => a + (f(e) || 0), 0));
    const soldProfit = tot((e) => e.profit ?? 0);
    const soldRevenueCosted = Object.values(byProduct).reduce((a: number, e: any) => a + (e.profit != null ? e.profit + e.soldCost : 0), 0);
    const soldAmount = tot((e) => e.soldAmount);
    const soldUnits = tot((e) => e.sold);
    return {
      month: ym,
      byProduct, soldAmount, soldUnits, categories: cats,
      profit: {
        salesProfit: soldProfit, salesMargin: soldRevenueCosted > 0 ? Math.round((soldProfit / soldRevenueCosted) * 1000) / 10 : null, soldCost: tot((e) => e.soldCost),
        sessionCost: tot((e) => e.usedCost), sessionProducts: Object.values(byProduct).filter((e: any) => e.usedCost > 0).length,
        stockValue: tot((e) => e.stockValue ?? 0), productsNoCost: Object.values(byProduct).filter((e: any) => (e.noCostQty ?? 0) > 0).length,
        loss: r2(losses[0]?.loss ?? 0), lossNoCost: losses[0]?.noCost ?? 0,
      },
    };
  }

  /** Dinero por lote: lo invertido en comprarlo, lo vendido y ganado, lo usado en sesiones y lo perdido. */
  @Get('batches-finance') @Perm('inventory', 'view')
  async batchesFinance(@Query('productId') productId: string) {
    if (!productId) throw new BadRequestException('productId es obligatorio');
    const [batches, mvs] = await Promise.all([
      this.ds.getRepository(ProductBatch).find({ where: { productId } as any }),
      this.ds.getRepository(StockMovement).find({ where: { productId } as any }),
    ]);
    const noteIds = [...new Set(mvs.map((x) => x.saleNoteId).filter(Boolean))] as string[];
    const notes = noteIds.length ? await this.ds.getRepository(SaleNote).find({ where: { id: In(noteIds) } as any }) : [];
    const price = new Map<string, number>(); // precio unitario cobrado de este producto en cada nota
    for (const n of notes) {
      const it = ((n.items as any[]) ?? []).filter((i) => i.productId === productId);
      const q = it.reduce((a, i) => a + Number(i.quantity), 0);
      if (q > 0) price.set(n.id, it.reduce((a, i) => a + Number(i.quantity) * Number(i.unitPrice), 0) / q);
    }
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const out: Record<string, any> = {};
    for (const b of batches) out[b.id] = { invested: 0, soldUnits: 0, soldAmount: 0, soldCost: 0, profit: null as number | null, usedUnits: 0, usedCost: 0, lossUnits: 0, lossCost: 0, unitCost: b.unitCost };
    for (const x of mvs) {
      const e = x.batchId ? out[x.batchId] : null; if (!e) continue;
      const q = Number(x.quantity), c = x.unitCost ?? e.unitCost;
      if (x.type === 'in' && !x.sessionId && !x.saleNoteId) { if (x.unitCost != null) e.invested += q * Number(x.unitCost); continue; }
      const sg = x.type === 'out' ? 1 : x.type === 'in' ? -1 : 0;
      if (x.saleNoteId && sg) { e.soldUnits += sg * q; e.soldAmount += sg * q * (price.get(x.saleNoteId) ?? 0); if (c != null) e.soldCost += sg * q * Number(c); }
      else if (x.sessionId && sg) { e.usedUnits += sg * q; if (c != null) e.usedCost += sg * q * Number(c); }
      else if (x.type === 'out' || (x.type === 'adjust' && q < 0)) { const u = x.type === 'out' ? q : -q; e.lossUnits += u; if (c != null) e.lossCost += u * Number(c); }
    }
    for (const b of batches) { const e = out[b.id]; if (e.unitCost != null && e.soldUnits > 0) e.profit = r2(e.soldAmount - e.soldCost); for (const k of ['invested', 'soldAmount', 'soldCost', 'usedCost', 'lossCost']) e[k] = r2(e[k]); }
    return { data: out };
  }

  @Get('usage') @Perm('inventory', 'view')
  async usage(@Query() q: any) {
    const from = q.from ? new Date(q.from) : new Date(Date.now() - 90 * 864e5), to = q.to ? new Date(q.to) : new Date();
    const rows = fromDb(await this.ds.query(
      `SELECT sp.producto_id, p.nombre, p.unidad, s.fisioterapeuta_id, ph.nombre_completo AS physio,
              SUM(sp.cantidad)::float AS qty, COUNT(DISTINCT s.id)::int AS sessions, MAX(s.fecha_sesion) AS last
         FROM productos_sesion sp
         JOIN sesiones s ON s.id = sp.sesion_id
         JOIN productos p ON p.id = sp.producto_id
         JOIN fisioterapeutas ph ON ph.id = s.fisioterapeuta_id
        WHERE s.fecha_sesion >= $1 AND s.fecha_sesion <= $2
        GROUP BY sp.producto_id, p.nombre, p.unidad, s.fisioterapeuta_id, ph.nombre_completo
        ORDER BY p.nombre, qty DESC`, [from, to]));
    const by = new Map<string, any>();
    for (const r of rows) {
      const e = by.get(r.productId) ?? { productId: r.productId, name: r.name, unit: r.unit, total: 0, sessions: 0, last: r.last, byPhysio: [] };
      e.total += r.qty; e.sessions += r.sessions; if (new Date(r.last) > new Date(e.last)) e.last = r.last;
      e.byPhysio.push({ physiotherapistId: r.physiotherapistId, name: r.physio, qty: r.qty, sessions: r.sessions }); by.set(r.productId, e);
    }
    return { from, to, data: [...by.values()].sort((a, b) => b.total - a.total) };
  }

  /** Baja de un lote vencido: saca todo lo que queda del lote y lo registra como salida «Baja por vencimiento». */
  @Post('batches/:id/write-off') @Perm('inventory', 'create')
  writeOff(@Param('id') id: string, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      const b = await m.findOneBy(ProductBatch, { id });
      if (!b) throw new NotFoundException('Lote no encontrado');
      if (!(Number(b.quantity) > 0)) throw new BadRequestException('Este lote ya no tiene existencias');
      if (!b.expiresAt || b.expiresAt >= today()) throw new BadRequestException('Solo se puede dar de baja un lote vencido');
      const qty = Number(b.quantity);
      await this.inv.consume(m, { productId: b.productId, quantity: qty, batchId: b.id, allowExpired: true, reason: 'Baja por vencimiento', userId: u.id });
      return { ok: true, batchId: b.id, quantity: qty };
    });
  }

  /** type: in (entrada con lote) | out (salida manual, FEFO) | adjust (fija cantidad de un lote) */
  @Post('movements') @Perm('inventory', 'create')
  move(@Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction((m): Promise<any> => {
      if (b.type === 'in') return this.inv.addStock(m, { ...b, userId: u.id });
      if (b.type === 'out') return this.inv.consume(m, { ...b, allowExpired: true, reason: b.reason || 'Salida manual', userId: u.id }).then((used) => ({ used }));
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
  @Inject(InventoryService) inv: InventoryService;

  /** Productos a la venta (para agregarlos a un recibo de pago). */
  @Get('meta/products') @Perm('sales', 'create')
  forSale() {
    return this.ds.getRepository(Product).find({ where: { active: true, forSale: true } as any, order: { name: 'ASC' }, select: ['id', 'name', 'unit', 'currentStock', 'salePrice', 'photoAt'] as any })
      .then((data) => ({ data }));
  }

  /* ───── Recibos de pago: uno por cada cobro; sus líneas son los pagos (abono a un paquete y/o producto vendido) ───── */

  /** Arma los recibos con sus líneas, la sesión y el N.º de pago de cada abono dentro de su compra */
  private async receiptData(m: EntityManager, receipts: Receipt[]) {
    if (!receipts.length) return [];
    const pays = await m.find(Payment, { where: { receiptId: In(receipts.map((r) => r.id)) } as any, order: { paidAt: 'ASC', createdAt: 'ASC' } });
    const noteIds = [...new Set(pays.map((p) => p.saleNoteId))];
    const notes = noteIds.length ? await m.find(SaleNote, { where: { id: In(noteIds) } as any }) : [];
    const pts = noteIds.length ? await m.find(PatientTreatment, { where: { saleNoteId: In(noteIds) } as any, relations: ['package', 'treatment'] }) : [];
    const all = noteIds.length ? await m.find(Payment, { where: { saleNoteId: In(noteIds) } as any, order: { paidAt: 'ASC', createdAt: 'ASC', id: 'ASC' } }) : [];
    const ord = new Map<string, number>(); const cnt = new Map<string, number>();
    for (const p of all) { const k = (cnt.get(p.saleNoteId) ?? 0) + 1; cnt.set(p.saleNoteId, k); ord.set(p.id, k); }
    const sids = receipts.map((r) => r.sessionId).filter(Boolean) as string[];
    const sess = sids.length ? await m.find(Session, { where: { id: In(sids) } as any, relations: ['treatment'] }) : [];
    const pname = (rows: PatientTreatment[]) => { const pk = rows.find((x) => x.package)?.package; return pk ? (pk.custom ? String(pk.name).split(' · ')[0] : pk.name) : rows.length === 1 ? rows[0].treatment?.name : null; };
    return receipts.map((r) => {
      const ss = sess.find((x) => x.id === r.sessionId);
      const lines = pays.filter((p) => p.receiptId === r.id).map((p) => {
        const note = notes.find((n) => n.id === p.saleNoteId)!; const rows = pts.filter((x) => x.saleNoteId === p.saleNoteId);
        const kind = rows.length ? 'package' : (note.items as any[]).some((i) => i.productId) ? 'product' : 'other';
        const title = kind === 'package' ? pname(rows) ?? note.concept : '';
        return {
          paymentId: p.id, saleNoteId: p.saleNoteId, kind, method: p.method, amount: Number(p.amount), order: ord.get(p.id) ?? 1, status: note.status,
          concept: kind === 'package' ? `Abono al paquete ${title}` : kind === 'product' ? (note.items as any[]).map((i) => `${i.description}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`).join(', ') : note.concept,
          items: kind === 'product' ? note.items : undefined,
        };
      });
      return { id: r.id, number: r.number, patientId: r.patientId, paidAt: r.paidAt, total: Number(r.total), sessionId: r.sessionId, notes: r.notes,
        session: ss ? { number: ss.sessionNumber, treatment: ss.treatment?.name ?? null, at: ss.sessionAt } : null, lines };
    });
  }

  /** Recibos del paciente (más reciente primero) */
  @Get('meta/receipts') @Perm('sales', 'view')
  async receipts(@Query('patientId') patientId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(patientId ?? '')) throw new BadRequestException('patientId inválido');
    const rs = await this.ds.manager.find(Receipt, { where: { patientId } as any, order: { paidAt: 'DESC', createdAt: 'DESC' } });
    return { data: await this.receiptData(this.ds.manager, rs) };
  }

  /** Un recibo: sus conceptos y, por cada paquete abonado, el historial de pagos hasta ese recibo con el saldo a esa fecha */
  @Get('meta/receipts/:rid') @Perm('sales', 'view')
  async receiptOne(@Param('rid') rid: string) { return this.receiptDetail(this.ds.manager, rid); }

  private async receiptDetail(m: EntityManager, rid: string) {
    const rc = await m.findOne(Receipt, { where: { id: rid }, relations: ['patient'] });
    if (!rc) throw new NotFoundException('Recibo no encontrado');
    const [data] = await this.receiptData(m, [rc]);
    const packages: any[] = [];
    for (const ln of data.lines.filter((l) => l.kind === 'package')) {
      const note = await m.findOneByOrFail(SaleNote, { id: ln.saleNoteId });
      const pays = await m.find(Payment, { where: { saleNoteId: note.id } as any, order: { paidAt: 'ASC', createdAt: 'ASC', id: 'ASC' } });
      const upto = pays.slice(0, pays.findIndex((p) => p.id === ln.paymentId) + 1);
      const rcs = await this.receiptData(m, await m.find(Receipt, { where: { id: In([...new Set(upto.map((p) => p.receiptId).filter(Boolean))] as string[]) } as any }));
      const paidToDate = Math.round(upto.reduce((n, p) => n + Number(p.amount), 0) * 100) / 100;
      packages.push({
        saleNoteId: note.id, name: ln.concept.replace(/^Abono al paquete /, ''), price: Number(note.total), paidToDate, balanceAtDate: Math.round((Number(note.total) - paidToDate) * 100) / 100,
        paidNow: Number(note.paid), balanceNow: Number(note.balance), status: note.status,
        payments: upto.map((p, i) => { const r = rcs.find((x) => x.id === p.receiptId); return { n: i + 1, receiptId: p.receiptId, number: r?.number ?? null, paidAt: p.paidAt, amount: Number(p.amount), method: p.method, type: p.type, session: r?.session ?? null, current: p.id === ln.paymentId }; }),
      });
    }
    const [co] = await m.find(Company, { take: 1 });
    return { ...data, patient: { id: rc.patient.id, code: rc.patient.code, firstName: rc.patient.firstName, lastName: rc.patient.lastName, phone: (rc.patient as any).phone ?? null }, method: data.lines[0]?.method ?? null, packages,
      company: co ? { name: co.name, subtitle: co.subtitle, address: co.address, phone1: co.phone1, phone2: co.phone2, whatsapp: co.whatsapp } : null };
  }

  /**
   * Cobro: emite UN recibo con el abono a un paquete (compra exacta de la paciente) y/o la venta de productos.
   * El saldo del paquete baja solo por el abono; el recibo muestra el total cobrado por todos los conceptos.
   */
  @Post('receipt/charge') @Perm('sales', 'create')
  charge(@Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      const UUID = /^[0-9a-f-]{36}$/i;
      const pkg = b.package && Number(b.package.amount) > 0 ? b.package : null;
      const prods: { productId: string; quantity: number }[] = (Array.isArray(b.products) ? b.products : []).filter((x: any) => x?.productId && Number(x.quantity) > 0);
      if (!pkg && !prods.length) throw new BadRequestException('Elija «Abonar al paquete» o «Vender producto»');
      if (!UUID.test(b.patientId ?? '')) throw new BadRequestException('Falta el paciente');
      const method = b.method || 'cash'; const reference = b.reference || undefined;
      let note: SaleNote | null = null;
      if (pkg) {
        note = await m.findOneBy(SaleNote, { id: pkg.saleNoteId });
        if (!note || note.patientId !== b.patientId) throw new BadRequestException('La compra elegida no pertenece al paciente');
        if (!(await m.count(PatientTreatment, { where: { saleNoteId: note.id } as any }))) throw new BadRequestException('Elija un paquete o tratamiento comprado');
      }
      if (b.sessionId) { const s = b.sessionId && UUID.test(b.sessionId) ? await m.findOneBy(Session, { id: b.sessionId }) : null; if (!s || s.patientId !== b.patientId) throw new BadRequestException('La sesión no pertenece al paciente'); }
      const rc = await this.sales.newReceipt(m, { patientId: b.patientId, sessionId: b.sessionId || null, userId: u.id });
      if (pkg) await this.sales.addPayment(m, note!.id, { amount: Number(pkg.amount), method, reference }, u.id, { receiptId: rc.id });
      if (prods.length) {
        const items: any[] = [];
        for (const it of prods) {
          const pr = await m.findOneBy(Product, { id: it.productId });
          if (!pr || !pr.active || !pr.forSale) throw new BadRequestException('El producto no está disponible para la venta');
          items.push({ description: pr.name, quantity: Number(it.quantity), unitPrice: Number(pr.salePrice ?? 0), productId: pr.id });
        }
        const total = items.reduce((n, i) => n + i.quantity * i.unitPrice, 0);
        const sale = await this.sales.create(m, { patientId: b.patientId, concept: items.map((i) => i.description).join(', '), items, userId: u.id, number: rc.number, receiptId: rc.id, sessionId: b.sessionId || undefined,
          advance: total > 0.004 ? { amount: total, method, reference } : undefined });
        for (const it of (sale.items as any[]).filter((i) => i.productId))
          await this.inv.consume(m, { productId: it.productId, quantity: it.quantity, reason: `Venta ${rc.number}`, saleNoteId: sale.id, userId: u.id });
      }
      return this.receiptDetail(m, rc.id);
    });
  }

  @Post() @Perm('sales', 'create')
  create2(@Body() b: any, @CurrentUser() u: AuthUser) {
    return this.ds.transaction(async (m) => {
      // ítems que son productos: deben estar a la venta; el precio lo fija el sistema, no el navegador
      for (const it of (b.items ?? []).filter((i: any) => i.productId)) {
        const pr = await m.findOneBy(Product, { id: it.productId });
        if (!pr || !pr.active || !pr.forSale) throw new BadRequestException('El producto no está disponible para la venta');
        if (!(Number(it.quantity) > 0)) throw new BadRequestException(`Cantidad inválida para "${pr.name}"`);
        it.unitPrice = Number(pr.salePrice ?? 0); it.description = it.description || pr.name;
      }
      const n = await this.sales.create(m, { ...b, userId: u.id });
      for (const it of (n.items as any[]).filter((i) => i.productId))
        await this.inv.consume(m, { productId: it.productId, quantity: it.quantity, reason: `Venta ${n.number}`, saleNoteId: n.id, userId: u.id });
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

  /**
   * Anular una compra hecha por error. Recepción puede anularla solo si aún no tiene sesiones realizadas ni pagos;
   * si ya las tiene, solo el administrador. La nota y los tratamientos del paciente quedan «Anulados» (no se borran:
   * las sesiones ya realizadas y el historial se conservan).
   */
  @Patch(':id/cancel') @Perm('sales', 'edit')
  async cancel(@Param('id') id: string, @Body() b: any, @CurrentUser() u: AuthUser) {
    const reason = String(b?.reason ?? '').trim();
    if (!reason) throw new BadRequestException('Indique el motivo de la anulación');
    const note = await this.get(id);
    if ((note as any).status === 'cancelled') throw new BadRequestException('El recibo de pago ya está anulado');
    const isAdmin = u.role === 'Administrador' || !!u.permissions?.sales?.includes('authorize');
    const [{ used }] = await this.ds.query(`SELECT COALESCE(SUM(sesiones_usadas),0)::int used FROM tratamientos_paciente WHERE nota_venta_id = $1`, [id]);
    if (!isAdmin && (used > 0 || Number((note as any).paid) > 0))
      throw new ForbiddenException('Esta compra ya tiene sesiones realizadas o pagos: solo el administrador puede anularla');
    await this.ds.transaction(async (m) => {
      await m.update(SaleNote, { id }, { status: 'cancelled', cancelReason: reason });
      await m.update(PatientTreatment, { saleNoteId: id } as any, { status: 'cancelled' } as any);
      // devolver al inventario los productos vendidos en esta nota
      const outs = await m.find(StockMovement, { where: { saleNoteId: id, type: 'out' } as any });
      for (const mv of outs) {
        if (mv.batchId) await m.query(`UPDATE lotes_producto SET cantidad = cantidad + $1 WHERE id=$2`, [mv.quantity, mv.batchId]);
        await m.save(m.create(StockMovement, { productId: mv.productId, batchId: mv.batchId, type: 'in', quantity: mv.quantity, reason: `Reversión por anulación de ${(note as any).number}`, saleNoteId: id, unitCost: mv.unitCost ?? null }));
        await this.inv.refreshStock(m, mv.productId);
      }
    });
    return this.get(id);
  }
}

/** EGRESOS del spa (contabilidad): compras de insumos, servicios básicos, alquiler, sueldos… */
export class ExpensesController extends CrudController('expenses', Expense, {
  module: 'accounting', search: ['concept', 'category', 'supplier'], filters: ['category', 'method'], dateField: 'spentOn', order: { spentOn: 'DESC', receiptNumber: 'DESC' },
  prepare: async (b, { mode, manager, existing, user }) => {
    delete b.receiptNumber; delete b.balance; delete b.createdById;
    if ('concept' in b || mode === 'create') { b.concept = String(b.concept ?? '').trim(); if (!b.concept) throw new BadRequestException('Escriba el concepto del egreso'); }
    if ('category' in b) b.category = String(b.category ?? '').trim() || 'Otros';
    if ('spentOn' in b && !/^\d{4}-\d{2}-\d{2}$/.test(String(b.spentOn))) throw new BadRequestException('La fecha no es válida');
    const total = 'total' in b ? Number(b.total) : Number(existing?.total ?? 0);
    if (!Number.isFinite(total) || total <= 0) throw new BadRequestException('El monto total debe ser mayor a 0');
    // si no se indica lo pagado al crear, se asume pagado por completo
    const paid = 'paid' in b && b.paid !== '' && b.paid !== null ? Number(b.paid) : mode === 'create' ? total : Number(existing?.paid ?? 0);
    if (!Number.isFinite(paid) || paid < 0) throw new BadRequestException('El pago realizado no es válido');
    if (paid > total + 0.001) throw new BadRequestException('El pago realizado no puede ser mayor al monto total');
    b.total = Math.round(total * 100) / 100; b.paid = Math.round(paid * 100) / 100; b.balance = Math.round((total - paid) * 100) / 100;
    // el N.º de egreso se toma al final, cuando ya pasó todas las validaciones (así no se saltan números)
    if (mode === 'create') { const [{ n }] = await manager.query(`SELECT nextval('secuencia_egreso') n`); b.receiptNumber = Number(n); b.createdById = user?.id; }
    return b;
  },
}) {}

export class PaymentsController extends CrudController('payments', Payment, {
  module: 'sales', relations: ['saleNote', 'saleNote.patient'], filters: ['saleNoteId', 'method'], dateField: 'paidAt',
  order: { paidAt: 'DESC' }, exclude: ['create', 'update', 'delete'],
}) {}

/* ───────────────────────── USUARIOS / ROLES / AUDITORÍA ───────────────────────── */

export class UsersController extends CrudController('users', User, {
  module: 'users', relations: ['role'], search: ['fullName', 'email', 'username'], filters: ['active', 'roleId', 'patientId'], order: { fullName: 'ASC' }, exclude: ['delete'],
  prepare: async (b, { mode, existing, manager }) => {
    delete b.failedAttempts; delete b.lockedAt;   // solo los gestiona el sistema
    if (b.password) {
      if (String(b.password).length < 8) throw new BadRequestException('La contraseña debe tener al menos 8 caracteres');
      b.passwordHash = await bcrypt.hash(b.password, 10);
    } else if (mode === 'create') throw new BadRequestException('La contraseña es obligatoria');
    delete b.password;
    if ('permissionOverrides' in b) {
      // solo módulos y acciones conocidos, valores booleanos; lo vacío se elimina
      const clean: Record<string, Record<string, boolean>> = {};
      for (const [m, acts] of Object.entries(b.permissionOverrides ?? {})) {
        if (!(m in MODULES) || typeof acts !== 'object' || !acts) continue;
        for (const [a, on] of Object.entries(acts as any)) if ((ACTIONS as readonly string[]).includes(a) && typeof on === 'boolean') (clean[m] ??= {})[a] = on;
      }
      b.permissionOverrides = Object.keys(clean).length ? clean : null;
    }
    if (b.status !== undefined) {
      if (!['active', 'blocked', 'inactive'].includes(b.status)) throw new BadRequestException('Estado de cuenta no válido');
      b.active = b.status === 'active';
      if (b.status === 'active') { b.failedAttempts = 0; b.lockedAt = null; }   // al reactivar/desbloquear se reinicia el contador
      else if (b.status === 'blocked' && !(existing?.lockedAt)) b.lockedAt = new Date();           // bloqueado o de baja = no puede iniciar sesión (ni usar una sesión abierta)
    }
    if (b.email) b.email = String(b.email).trim().toLowerCase();
    // Cuenta de paciente: rol Paciente ⇔ ficha de paciente (una cuenta por paciente)
    const roleId = b.roleId ?? existing?.roleId;
    const role = roleId ? await manager.findOneBy(Role, { id: roleId }) : null;
    if (role?.name === 'Paciente') {
      const pid = b.patientId ?? existing?.patientId;
      if (!pid) throw new BadRequestException('Una cuenta de paciente debe estar vinculada a un paciente (créela desde la ficha del paciente)');
      if (!(await manager.findOneBy(Patient, { id: pid }))) throw new BadRequestException('Paciente no encontrado');
      const dup = await manager.findOneBy(User, { patientId: pid });
      if (dup && dup.id !== existing?.id) throw new BadRequestException('Ese paciente ya tiene una cuenta de acceso');
      b.patientId = pid;
      b.permissionOverrides = null;   // el paciente no admite permisos particulares
    } else if (role) {
      if (b.patientId) throw new BadRequestException('Solo las cuentas con rol Paciente se vinculan a un paciente');
      if (existing?.patientId) b.patientId = null;
    }
    if ('username' in b) {
      const u = String(b.username ?? '').trim().toLowerCase();
      if (!u) b.username = null;
      else if (!/^[a-z0-9._-]{3,30}$/.test(u)) throw new BadRequestException('El nombre de usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo (sin espacios ni @)');
      else b.username = u;
    }
    return b;
  },
}) {}

const cleanPerms = (p: any) => {
  const out: Record<string, string[]> = {};
  for (const [m, acts] of Object.entries(p ?? {})) {
    if (!(m in MODULES) || !Array.isArray(acts)) continue;
    const ok = (acts as string[]).filter((a) => (ACTIONS as readonly string[]).includes(a));
    if (ok.length) out[m] = [...new Set(ok)];
  }
  return out;
};

export class RolesController extends CrudController('roles', Role, {
  module: 'users', order: { name: 'ASC' },
  prepare: async (b, { mode, existing, manager }) => {
    if (existing?.name === 'Administrador') throw new ForbiddenException('El rol Administrador no puede modificarse');
    if (existing?.name === 'Paciente') throw new ForbiddenException('El rol Paciente es del sistema: su acceso es solo el portal y no puede modificarse');
    if (String(b.name ?? '').trim().toLowerCase() === 'paciente' && mode === 'create') throw new BadRequestException('Ya existe el rol Paciente');
    const out: any = {};
    if (mode === 'create' || 'name' in b) {
      const name = String(b.name ?? '').trim();
      if (name.length < 2 || name.length > 40) throw new BadRequestException('El nombre del rol debe tener entre 2 y 40 caracteres');
      const dup = await manager.getRepository(Role).createQueryBuilder('r').where('LOWER(r.name) = LOWER(:n)', { n: name }).getOne();
      if (dup && dup.id !== existing?.id) throw new BadRequestException('Ya existe un rol con ese nombre');
      out.name = name;
    }
    if ('description' in b) out.description = String(b.description ?? '').trim().slice(0, 200) || null;
    if (mode === 'create' || 'permissions' in b) out.permissions = cleanPerms(b.permissions);
    return out;
  },
  beforeRemove: async (row, { manager }) => {
    if (row.name === 'Administrador' || row.name === 'Paciente') throw new ForbiddenException(`El rol ${row.name} no puede eliminarse`);
    const n = await manager.getRepository(User).count({ where: { roleId: row.id } as any });
    if (n > 0) throw new BadRequestException(`No se puede eliminar: ${n} usuario${n === 1 ? '' : 's'} ${n === 1 ? 'tiene' : 'tienen'} este rol. Cámbieles el rol primero.`);
  },
}) {}

export class AuditController extends CrudController('audit-logs', AuditLog, {
  module: 'audit', search: ['userEmail', 'entity', 'action'], filters: ['userId', 'action', 'entity', 'entityId'],
  dateField: 'createdAt', order: { createdAt: 'DESC' }, exclude: ['create', 'update', 'delete'],
}) {}

export const DOMAIN_CONTROLLERS = [
  PatientsController, EmergencyContactsController, PatientFilesController, ConsentsController, AssessmentsController, BodyMeasureTypesController, AssessmentOptionsController,
  MeasurementsController, CategoriesController, ProductCategoriesController, TreatmentsController, PackagesController, PromotionsController, PhysiotherapistsController,
  PatientTreatmentsController, AppointmentsController, SessionsController, ProductsController, InventoryController,
  SalesController, PaymentsController, ExpensesController, UsersController, RolesController, AuditController,
];
