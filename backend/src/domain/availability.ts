import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Between, DataSource, EntityManager, In } from 'typeorm';
import { Appointment, BusinessHours, Physiotherapist, StaffExtraHours, StaffPermission, StaffSchedule } from '../entities';
import { Perm } from '../common/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../common/guards';

const TZ = 'America/La_Paz';
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Fecha (YYYY-MM-DD), día de la semana (0=domingo) y minutos del día, en hora de Bolivia. */
function local(value: Date | string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, dow: new Date(`${date}T12:00:00Z`).getUTCDay(), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function merge(ranges: { s: number; e: number }[]) {
  const out: { s: number; e: number }[] = [];
  for (const r of [...ranges].sort((a, b) => a.s - b.s)) {
    const last = out[out.length - 1];
    if (last && r.s <= last.e) last.e = Math.max(last.e, r.e); else out.push({ ...r });
  }
  return out;
}

const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Feriado que cae en esa fecha (fijo: mes/día cada año; especial: fecha exacta). */
export function holidayFor(cfg: BusinessHours, date: string) {
  const month = Number(date.slice(5, 7)), day = Number(date.slice(8, 10));
  return (cfg.holidays ?? []).find((h) => (h.type === 'special' ? h.date === date : h.month === month && h.day === day));
}

/** Tramos de atención general de una fecha: excepción > feriado > semana habitual. */
export function businessRangesFor(cfg: BusinessHours, date: string, dow: number) {
  const ex = (cfg.exceptions ?? []).find((x) => x.date === date);
  if (ex?.type === 'special') return { ranges: ex.ranges.map((r) => ({ s: mins(r.start), e: mins(r.end) })), closedBy: null as string | null };
  if (ex?.type === 'closed') return { ranges: [], closedBy: ex.reason ? `Cierre: ${ex.reason}` : 'Cierre puntual' };
  const h = holidayFor(cfg, date);
  if (h) return { ranges: [], closedBy: `Feriado: ${h.name}` };
  return { ranges: (cfg.weekly ?? []).filter((w) => w.weekday === dow).map((w) => ({ s: mins(w.start), e: mins(w.end) })), closedBy: null };
}

/** El spa debe estar abierto en el horario pedido (horario semanal, excepciones y feriados). Sin configuración: no se restringe. */
export async function assertBusinessOpen(m: EntityManager, startsAt: Date | string, endsAt: Date | string, physioCovers = false) {
  const cfg = (await m.find(BusinessHours, { take: 1 }))[0];
  if (!cfg) return;
  const from = local(startsAt), to = local(endsAt);
  if (from.date !== to.date) throw new BadRequestException('La cita debe comenzar y terminar el mismo día');
  const { ranges, closedBy } = businessRangesFor(cfg, from.date, from.dow);
  if (closedBy) throw new BadRequestException(`El spa no atiende esa fecha (${closedBy}). Elige otro día.`);
  const merged = merge(ranges);
  if (merged.some((r) => from.minutes >= r.s && to.minutes <= r.e)) return;
  if (physioCovers && merged.length) return;   // el spa abre ese día y el fisioterapeuta tiene su propio horario que cubre la cita
  throw new BadRequestException(merged.length
    ? `Fuera del horario de atención del spa. Ese día atiende: ${merged.map((r) => `${clock(r.s)}–${clock(r.e)}`).join(' · ')}.`
    : `El spa no atiende los ${DAY_NAMES[from.dow]}. Elige otro día.`);
}

/**
 * Valida que el fisioterapeuta pueda atender en [startsAt, endsAt]:
 *  - dentro de su horario habitual o de un horario extra autorizado de esa fecha;
 *  - sin cruzar un permiso activo.
 * Si aún no tiene ningún horario configurado, no se restringe por horario (solo por permisos).
 */
export async function assertStaffAvailable(m: EntityManager, physiotherapistId: string, startsAt: Date | string, endsAt: Date | string) {
  const physio = await m.findOne(Physiotherapist, { where: { id: physiotherapistId } });
  const name = physio?.fullName ?? 'El fisioterapeuta';
  const from = local(startsAt), to = local(endsAt);
  const [schedules, extras, permissions] = await Promise.all([
    m.find(StaffSchedule, { where: { physiotherapistId, active: true } }),
    m.find(StaffExtraHours, { where: { physiotherapistId, status: 'authorized' } }),
    m.find(StaffPermission, { where: { physiotherapistId, active: true } }),
  ]);
  // Si el horario propio del fisioterapeuta cubre la cita, puede ir más allá del horario general del spa (que sigue mandando en cierres, feriados y días sin atención)
  const own = merge([
    ...schedules.filter((x) => x.kind !== 'free' && x.weekday === from.dow).map((x) => ({ s: mins(x.startTime), e: mins(x.endTime) })),
    ...extras.filter((x) => x.date === from.date).map((x) => ({ s: mins(x.startTime), e: mins(x.endTime) })),
  ]);
  const covers = from.date === to.date && own.some((r) => from.minutes >= r.s && to.minutes <= r.e);
  await assertBusinessOpen(m, startsAt, endsAt, covers);
  const a = new Date(startsAt).getTime(), b = new Date(endsAt).getTime();
  const perm = permissions.find((p) => new Date(p.startsAt).getTime() < b && new Date(p.endsAt).getTime() > a);
  if (perm) throw new BadRequestException(`${name} tiene un permiso en ese horario${perm.reason ? ` (${perm.reason})` : ''}. Elige otra hora u otro fisioterapeuta.`);

  if (!schedules.length && !extras.length) return;
  if (from.date !== to.date) throw new BadRequestException('La cita debe comenzar y terminar el mismo día');
  const ranges = merge([
    ...schedules.filter((x) => x.kind !== 'free' && x.weekday === from.dow).map((x) => ({ s: mins(x.startTime), e: mins(x.endTime) })),
    ...extras.filter((x) => x.date === from.date).map((x) => ({ s: mins(x.startTime), e: mins(x.endTime) })),
  ]);
  if (ranges.some((r) => from.minutes >= r.s && to.minutes <= r.e)) return;
  throw new BadRequestException(ranges.length
    ? `${name} no atiende en ese horario. Disponible ese día: ${ranges.map((r) => `${clock(r.s)}–${clock(r.e)}`).join(' · ')}.`
    : `${name} no trabaja ese día. Elige otra fecha u otro fisioterapeuta.`);
}

const timeOk = (v: any) => typeof v === 'string' && HHMM.test(v);
function checkRange(startTime: any, endTime: any) {
  if (!timeOk(startTime) || !timeOk(endTime)) throw new BadRequestException('Las horas deben tener el formato HH:MM');
  if (mins(endTime) <= mins(startTime)) throw new BadRequestException('La hora final debe ser posterior a la inicial');
}
const clean = (v: any) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 255) : null);

@Controller('availability')
export class AvailabilityController {
  constructor(@InjectDataSource() private ds: DataSource) {}

  /** Todo el personal: lo usa la Agenda (cualquier rol con sesión). */
  @UseGuards(JwtAuthGuard) @Get()
  async all() {
    const [schedules, extraHours, permissions] = await Promise.all([
      this.ds.getRepository(StaffSchedule).find({ order: { weekday: 'ASC', startTime: 'ASC' } }),
      this.ds.getRepository(StaffExtraHours).find({ order: { date: 'DESC', startTime: 'ASC' } }),
      this.ds.getRepository(StaffPermission).find({ order: { startsAt: 'DESC' } }),
    ]);
    return { schedules, extraHours, permissions };
  }

  /** Reemplaza la semana laboral completa de un fisioterapeuta. */
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Put('week/:physioId') @Perm('physiotherapists', 'edit')
  async saveWeek(@Param('physioId') physioId: string, @Body() body: { schedules?: { weekday: number; startTime: string; endTime: string; breakReason?: string; kind?: string }[] }) {
    const list = body.schedules ?? [];
    if (!Array.isArray(list)) throw new BadRequestException('Horarios inválidos');
    for (const x of list) {
      if (!Number.isInteger(x.weekday) || x.weekday < 0 || x.weekday > 6) throw new BadRequestException('Día de la semana inválido');
      checkRange(x.startTime, x.endTime);
      if (x.kind !== undefined && x.kind !== 'work' && x.kind !== 'free') throw new BadRequestException('Estado de horario inválido');
    }
    for (let d = 0; d < 7; d++) {
      const day = list.filter((x) => x.weekday === d).sort((a, b) => mins(a.startTime) - mins(b.startTime));
      for (let i = 1; i < day.length; i++) if (mins(day[i].startTime) < mins(day[i - 1].endTime)) throw new BadRequestException('Hay horarios que se cruzan en un mismo día');
    }
    return this.ds.transaction(async (m) => {
      if (!(await m.findOne(Physiotherapist, { where: { id: physioId } }))) throw new NotFoundException('Fisioterapeuta no encontrado');
      await m.delete(StaffSchedule, { physiotherapistId: physioId });
      await m.save(list.map((x) => m.create(StaffSchedule, { physiotherapistId: physioId, weekday: x.weekday, startTime: x.startTime, endTime: x.endTime, breakReason: clean(x.breakReason), kind: x.kind === 'free' ? 'free' : 'work', active: true })));
      return m.find(StaffSchedule, { where: { physiotherapistId: physioId }, order: { weekday: 'ASC', startTime: 'ASC' } });
    });
  }

  /* ── Horarios extras ── */
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('extra-hours') @Perm('physiotherapists', 'create')
  async addExtra(@Body() b: any) {
    if (!b.physiotherapistId || !/^\d{4}-\d{2}-\d{2}$/.test(b.date ?? '')) throw new BadRequestException('Fisioterapeuta y fecha son obligatorios');
    checkRange(b.startTime, b.endTime);
    const repo = this.ds.getRepository(StaffExtraHours);
    return repo.save(repo.create({ physiotherapistId: b.physiotherapistId, date: b.date, startTime: b.startTime, endTime: b.endTime, reason: clean(b.reason), status: 'authorized' }));
  }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Patch('extra-hours/:id') @Perm('physiotherapists', 'edit')
  async editExtra(@Param('id') id: string, @Body() b: any) {
    const repo = this.ds.getRepository(StaffExtraHours); const row = await repo.findOneBy({ id });
    if (!row) throw new NotFoundException('Registro no encontrado');
    const next = { date: b.date ?? row.date, startTime: b.startTime ?? row.startTime, endTime: b.endTime ?? row.endTime };
    checkRange(next.startTime, next.endTime);
    return repo.save(Object.assign(row, next, { reason: b.reason !== undefined ? clean(b.reason) : row.reason, status: ['authorized', 'cancelled'].includes(b.status) ? b.status : row.status }));
  }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('extra-hours/:id') @Perm('physiotherapists', 'delete')
  async delExtra(@Param('id') id: string) { await this.ds.getRepository(StaffExtraHours).delete(id); return { ok: true }; }

  /* ── Ausencias (día completo): bloquean reservas y listan las citas afectadas ── */
  private affected(physiotherapistId: string, from: Date, to: Date) {
    return this.ds.getRepository(Appointment).find({ where: { physiotherapistId, status: In(['scheduled', 'confirmed']), startsAt: Between(from, to) }, relations: ['patient', 'treatment', 'physiotherapist'], order: { startsAt: 'ASC' } });
  }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Get('absences') @Perm('absences', 'view')
  async absences() {
    const rows = await this.ds.getRepository(StaffPermission).find({ where: { absence: true }, relations: ['physiotherapist'], order: { startsAt: 'DESC' }, take: 60 });
    const now = Date.now() - 86400000;
    const data = await Promise.all(rows.map(async (r) => ({ ...r, pending: new Date(r.endsAt).getTime() >= now ? (await this.affected(r.physiotherapistId, r.startsAt, r.endsAt)).length : 0 })));
    return { data };
  }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('absences') @Perm('absences', 'create')
  async addAbsence(@Body() b: any) {
    const D = /^\d{4}-\d{2}-\d{2}$/;
    if (!b.physiotherapistId || !D.test(b.date ?? '')) throw new BadRequestException('Indique el fisioterapeuta y la fecha de la ausencia');
    const endDate = D.test(b.endDate ?? '') ? b.endDate : b.date;
    if (endDate < b.date) throw new BadRequestException('La fecha final no puede ser anterior a la inicial');
    const startsAt = new Date(`${b.date}T00:00:00-04:00`), endsAt = new Date(`${endDate}T23:59:59.999-04:00`);
    if ((+endsAt - +startsAt) / 86400000 > 60) throw new BadRequestException('Una ausencia no puede durar más de 60 días');
    if (!(await this.ds.getRepository(Physiotherapist).findOne({ where: { id: b.physiotherapistId } }))) throw new NotFoundException('Fisioterapeuta no encontrado');
    const repo = this.ds.getRepository(StaffPermission);
    const absence = await repo.save(repo.create({ physiotherapistId: b.physiotherapistId, startsAt, endsAt, reason: clean(b.reason) ?? 'Ausencia', active: true, absence: true }));
    return { absence, affected: await this.affected(b.physiotherapistId, startsAt, endsAt) };
  }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Get('absences/:id/affected') @Perm('absences', 'view')
  async absenceAffected(@Param('id') id: string) {
    const a = await this.ds.getRepository(StaffPermission).findOne({ where: { id }, relations: ['physiotherapist'] });
    if (!a) throw new NotFoundException('Ausencia no encontrada');
    return { absence: a, affected: await this.affected(a.physiotherapistId, a.startsAt, a.endsAt) };
  }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('absences/:id') @Perm('absences', 'delete')
  async delAbsence(@Param('id') id: string) { await this.ds.getRepository(StaffPermission).delete({ id, absence: true }); return { ok: true }; }

  /* ── Permisos ── */
  private permBody(b: any) {
    const s = new Date(b.startsAt), e = new Date(b.endsAt);
    if (isNaN(+s) || isNaN(+e)) throw new BadRequestException('Indique el inicio y el fin del permiso');
    if (e <= s) throw new BadRequestException('El fin del permiso debe ser posterior al inicio');
    return { startsAt: s, endsAt: e };
  }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('permissions') @Perm('physiotherapists', 'create')
  async addPerm(@Body() b: any) {
    if (!b.physiotherapistId) throw new BadRequestException('Seleccione al fisioterapeuta');
    const repo = this.ds.getRepository(StaffPermission);
    return repo.save(repo.create({ physiotherapistId: b.physiotherapistId, ...this.permBody(b), reason: clean(b.reason), active: true }));
  }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Patch('permissions/:id') @Perm('physiotherapists', 'edit')
  async editPerm(@Param('id') id: string, @Body() b: any) {
    const repo = this.ds.getRepository(StaffPermission); const row = await repo.findOneBy({ id });
    if (!row) throw new NotFoundException('Registro no encontrado');
    const t = this.permBody({ startsAt: b.startsAt ?? row.startsAt, endsAt: b.endsAt ?? row.endsAt });
    return repo.save(Object.assign(row, t, { reason: b.reason !== undefined ? clean(b.reason) : row.reason, active: typeof b.active === 'boolean' ? b.active : row.active }));
  }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('permissions/:id') @Perm('physiotherapists', 'delete')
  async delPerm(@Param('id') id: string) { await this.ds.getRepository(StaffPermission).delete(id); return { ok: true }; }
}

@Controller('business-hours')
export class BusinessHoursController {
  constructor(@InjectDataSource() private ds: DataSource) {}

  private async current() {
    const repo = this.ds.getRepository(BusinessHours);
    return (await repo.find({ take: 1 }))[0] ?? null;
  }

  /** Cualquier usuario con sesión (la Agenda lo necesita). configured=false: aún no se definió y no se restringe nada. */
  @UseGuards(JwtAuthGuard) @Get()
  async get() {
    const c = await this.current();
    return c ? { configured: true, intervalMinutes: c.intervalMinutes, weekly: c.weekly, exceptions: c.exceptions, holidays: c.holidays }
      : { configured: false, intervalMinutes: 30, weekly: [], exceptions: [], holidays: [] };
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard) @Put() @Perm('company', 'edit')
  async save(@Body() b: any) {
    const interval = Number(b.intervalMinutes ?? 30);
    if (![10, 15, 20, 30, 45, 60].includes(interval)) throw new BadRequestException('Intervalo de agenda inválido');
    const weekly = (Array.isArray(b.weekly) ? b.weekly : []).map((w: any) => {
      if (!Number.isInteger(w.weekday) || w.weekday < 0 || w.weekday > 6) throw new BadRequestException('Día de la semana inválido');
      checkRange(w.start, w.end);
      return { weekday: w.weekday, start: w.start, end: w.end };
    });
    for (let d = 0; d < 7; d++) {
      const day = weekly.filter((x: any) => x.weekday === d).sort((a: any, c: any) => mins(a.start) - mins(c.start));
      for (let i = 1; i < day.length; i++) if (mins(day[i].start) < mins(day[i - 1].end)) throw new BadRequestException('Hay tramos que se cruzan en un mismo día');
    }
    const seen = new Set<string>();
    const exceptions = (Array.isArray(b.exceptions) ? b.exceptions : []).map((x: any) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date ?? '')) throw new BadRequestException('Cada excepción necesita una fecha válida');
      if (seen.has(x.date)) throw new BadRequestException(`La fecha ${x.date} está repetida en las excepciones`);
      seen.add(x.date);
      const type = x.type === 'special' ? 'special' : 'closed';
      const ranges = type === 'special' ? (Array.isArray(x.ranges) ? x.ranges : []).map((r: any) => { checkRange(r.start, r.end); return { start: r.start, end: r.end }; }) : [];
      if (type === 'special' && !ranges.length) throw new BadRequestException(`La atención especial del ${x.date} necesita al menos un tramo`);
      return { date: x.date, type, reason: clean(x.reason) ?? undefined, ranges };
    });
    const holidays = (Array.isArray(b.holidays) ? b.holidays : []).map((h: any) => {
      const name = clean(h.name);
      if (!name) throw new BadRequestException('Todos los feriados necesitan un nombre');
      if (h.type === 'special') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(h.date ?? '')) throw new BadRequestException(`El feriado «${name}» necesita una fecha válida`);
        return { type: 'special', name, date: h.date };
      }
      const month = Number(h.month), day = Number(h.day);
      if (!(month >= 1 && month <= 12) || !(day >= 1 && day <= new Date(Date.UTC(2024, month, 0)).getUTCDate())) throw new BadRequestException(`El feriado «${name}» tiene una fecha inválida`);
      return { type: 'fixed', name, month, day };
    });
    const repo = this.ds.getRepository(BusinessHours);
    const row = (await this.current()) ?? repo.create();
    Object.assign(row, { intervalMinutes: interval, weekly, exceptions, holidays });
    await repo.save(row);
    return this.get();
  }
}

export { local as localParts, clock as clockOf };
