import { Not } from 'typeorm';
import { promoBadge } from './promos';
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Inject, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Appointment, BusinessHours, Patient, PatientTreatment, Physiotherapist, Promotion, SaleNote, Treatment, TreatmentPackage } from '../entities';
import { AuthUser, CurrentUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/guards';
import { assertStaffAvailable } from './availability';
import { assertNoOverlap } from './controllers';

const TZ_OFFSET = '-04:00';                 // Bolivia (sin horario de verano)
const MAX_OPEN = 3;                         // citas futuras abiertas por paciente
const MIN_CANCEL_HOURS = 2;
const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(d);
const toDate = (date: string, time: string) => new Date(`${date}T${time}:00${TZ_OFFSET}`);

/** Portal del paciente: todo se limita a la ficha vinculada a la cuenta (user.patientId); nunca se recibe un patientId del cliente. */
@Controller('portal')
@UseGuards(JwtAuthGuard)
export class PortalController {
  @Inject(DataSource) ds: DataSource;

  private patientId(u: AuthUser) {
    if (u.role !== 'Paciente' || !u.patientId) throw new ForbiddenException('Solo para cuentas de paciente');
    return u.patientId;
  }

  @Get('me')
  async me(@CurrentUser() u: AuthUser) {
    const pid = this.patientId(u);
    const m = this.ds.manager;
    const patient = await m.findOneBy(Patient, { id: pid });
    if (!patient) throw new NotFoundException('Paciente no encontrado');
    const [appointments, treatments, notes] = await Promise.all([
      m.find(Appointment, { where: { patientId: pid }, relations: ['treatment', 'physiotherapist'], order: { startsAt: 'DESC' }, take: 60 }),
      m.find(PatientTreatment, { where: { patientId: pid, status: Not('cancelled') }, relations: ['treatment', 'package'], order: { createdAt: 'DESC' } }),
      m.find(SaleNote, { where: { patientId: pid } as any }),
    ]);
    const balance = notes.filter((n: any) => n.status !== 'cancelled').reduce((s: number, n: any) => s + Math.max(0, Number(n.total ?? 0) - Number(n.paid ?? 0)), 0);
    return {
      patient: { id: patient.id, code: patient.code, firstName: patient.firstName, lastName: patient.lastName, phone: patient.phone, email: patient.email },
      appointments: appointments.map((a) => ({
        id: a.id, startsAt: a.startsAt, endsAt: a.endsAt, status: a.status, notes: a.notes,
        treatment: a.treatment ? { id: a.treatment.id, name: a.treatment.name } : null,
        physiotherapist: a.physiotherapist ? { id: a.physiotherapist.id, fullName: a.physiotherapist.fullName } : null,
      })),
      treatments: treatments.map((t) => ({
        id: t.id, name: t.treatment?.name, packageName: t.package?.name ?? null, totalSessions: t.totalSessions, usedSessions: t.usedSessions,
        status: t.status, expiresAt: t.expiresAt,
      })),
      balance: Math.round(balance * 100) / 100,
    };
  }

  @Get('catalog')
  async catalog() {
    const m = this.ds.manager;
    const day = ymd(new Date());
    const [treatments, packages, promos] = await Promise.all([
      m.find(Treatment, { where: { active: true }, order: { name: 'ASC' } }),
      m.find(TreatmentPackage, { where: { active: true }, order: { name: 'ASC' } }),
      m.find(Promotion, { where: { active: true }, order: { name: 'ASC' } }),
    ]);
    const byId = new Map(treatments.map((t) => [t.id, t]));
    return {
      treatments: treatments.map((t) => ({ id: t.id, name: t.name, description: t.description, durationMinutes: t.durationMinutes, price: t.price, pricePerSession: t.price })),
      packages: packages.map((p) => ({
        id: p.id, name: p.name, description: p.description, price: p.price, validityDays: p.validityDays,
        items: (p.items ?? []).filter((i) => byId.has(i.treatmentId)).map((i) => ({ treatmentId: i.treatmentId, name: byId.get(i.treatmentId)!.name, sessions: i.sessions })),
      })),
      promotions: promos
        .filter((p) => !p.endsOn || p.endsOn >= day)
        .map((p) => ({ id: p.id, name: p.name, description: p.description, discountPercent: p.discountPercent, badge: promoBadge(p), promoType: p.promoType, startsOn: p.startsOn, endsOn: p.endsOn, upcoming: !!p.startsOn && p.startsOn > day })),
    };
  }

  /** Horarios libres de un tratamiento en una fecha (reutiliza las mismas reglas que la agenda: horario del spa, del personal y choques). */
  @Get('slots')
  async slots(@CurrentUser() u: AuthUser, @Query('treatmentId') treatmentId: string, @Query('date') date: string) {
    this.patientId(u);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) throw new BadRequestException('Fecha inválida');
    const m = this.ds.manager;
    const t = await m.findOneBy(Treatment, { id: treatmentId, active: true } as any);
    if (!t) throw new NotFoundException('Tratamiento no disponible');
    if (date < ymd(new Date())) return { date, slots: [] };
    const step = (await m.find(BusinessHours, { take: 1 }))[0]?.intervalMinutes ?? 30;
    const physios = await m.find(Physiotherapist, { where: { active: true }, order: { fullName: 'ASC' } });
    const now = Date.now() + 60 * 60000;     // anticipación mínima: 1 hora
    const slots: { time: string; physiotherapistId: string; physiotherapist: string }[] = [];
    for (let min = 6 * 60; min <= 21 * 60; min += step) {
      const time = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
      const startsAt = toDate(date, time), endsAt = new Date(startsAt.getTime() + t.durationMinutes * 60000);
      if (startsAt.getTime() < now) continue;
      for (const ph of physios) {
        try {
          await assertStaffAvailable(m, ph.id, startsAt, endsAt);
          await assertNoOverlap(m, { physiotherapistId: ph.id, startsAt, endsAt });
          slots.push({ time, physiotherapistId: ph.id, physiotherapist: ph.fullName });
          break;                              // un profesional libre basta; el paciente elige la hora
        } catch { /* ocupado o fuera de horario */ }
      }
    }
    return { date, durationMinutes: t.durationMinutes, slots };
  }

  @Post('appointments')
  async book(@CurrentUser() u: AuthUser, @Body() b: { treatmentId: string; date: string; time: string; packageId?: string; promotionId?: string; notes?: string }) {
    const pid = this.patientId(u);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b?.date ?? '') || !/^\d{2}:\d{2}$/.test(b?.time ?? '')) throw new BadRequestException('Indique fecha y hora');
    return this.ds.transaction(async (m) => {
      const t = await m.findOneBy(Treatment, { id: b.treatmentId, active: true } as any);
      if (!t) throw new BadRequestException('Tratamiento no disponible');
      const tags: string[] = [];
      if (b.packageId) {
        const p = await m.findOneBy(TreatmentPackage, { id: b.packageId, active: true } as any);
        if (!p || !(p.items ?? []).some((i) => i.treatmentId === t.id)) throw new BadRequestException('Paquete no válido para ese tratamiento');
        tags.push(`Paquete: ${p.name}`);
      }
      if (b.promotionId) {
        const p = await m.findOneBy(Promotion, { id: b.promotionId, active: true } as any);
        const day = ymd(new Date());
        if (!p || (p.startsOn && p.startsOn > day) || (p.endsOn && p.endsOn < day)) throw new BadRequestException('La promoción no está vigente');
        tags.push(`Promoción: ${p.name} (${promoBadge(p)})`);
      }
      const open = await m.createQueryBuilder(Appointment, 'a').where('a.patientId = :pid AND a.startsAt > now() AND a.status IN (\'scheduled\',\'confirmed\')', { pid }).getCount();
      if (open >= MAX_OPEN) throw new BadRequestException(`Ya tiene ${MAX_OPEN} citas pendientes. Cancele una o espere a ser atendido para reservar otra.`);
      const startsAt = toDate(b.date, b.time), endsAt = new Date(startsAt.getTime() + t.durationMinutes * 60000);
      if (startsAt.getTime() < Date.now() + 60 * 60000) throw new BadRequestException('Reserve con al menos 1 hora de anticipación');
      // elige el primer profesional libre; si ninguno, informa el motivo del primero
      const physios = await m.find(Physiotherapist, { where: { active: true }, order: { fullName: 'ASC' } });
      let firstErr: any = null, chosen: Physiotherapist | null = null;
      for (const ph of physios) {
        try { await assertStaffAvailable(m, ph.id, startsAt, endsAt); await assertNoOverlap(m, { physiotherapistId: ph.id, startsAt, endsAt }); chosen = ph; break; }
        catch (e) { firstErr ??= e; }
      }
      if (!chosen) throw firstErr instanceof ConflictException || !firstErr ? new ConflictException('Ese horario ya no está disponible. Elija otro.') : firstErr;
      const note = ['[Portal]', ...tags, String(b.notes ?? '').trim().slice(0, 300)].filter(Boolean).join(' · ');
      const a = await m.save(m.create(Appointment, { patientId: pid, treatmentId: t.id, physiotherapistId: chosen.id, startsAt, endsAt, status: 'scheduled', notes: note } as any));
      return { id: a.id, startsAt: a.startsAt, endsAt: a.endsAt, treatment: t.name, physiotherapist: chosen.fullName };
    });
  }

  @Post('appointments/:id/cancel')
  async cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const pid = this.patientId(u);
    const a = await this.ds.manager.findOneBy(Appointment, { id, patientId: pid });
    if (!a) throw new NotFoundException('Cita no encontrada');
    if (!['scheduled', 'confirmed'].includes(a.status)) throw new BadRequestException('Esa cita ya no se puede cancelar');
    if (new Date(a.startsAt).getTime() - Date.now() < MIN_CANCEL_HOURS * 3600000) throw new BadRequestException(`Solo puede cancelar con más de ${MIN_CANCEL_HOURS} horas de anticipación. Llame al spa.`);
    await this.ds.manager.update(Appointment, id, { status: 'cancelled', cancelReason: 'Cancelada por el paciente (portal)' });
    return { ok: true };
  }
}
