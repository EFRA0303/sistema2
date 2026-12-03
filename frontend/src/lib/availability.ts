/** Disponibilidad del personal: horarios habituales, horarios extras y permisos. Espejo de la validación del servidor. */
export type Sched = { id: string; physiotherapistId: string; weekday: number; startTime: string; endTime: string; breakReason: string | null; kind?: string; active: boolean };
export type Extra = { id: string; physiotherapistId: string; date: string; startTime: string; endTime: string; reason: string | null; status: string };
export type Perm = { id: string; physiotherapistId: string; startsAt: string; endsAt: string; reason: string | null; active: boolean };
export type AvData = { schedules: Sched[]; extraHours: Extra[]; permissions: Perm[] };
export const EMPTY_AV: AvData = { schedules: [], extraHours: [], permissions: [] };

/** Lunes→domingo (valor = Date.getDay()) */
export const WEEK: { d: number; label: string; short: string }[] = [
  { d: 1, label: 'Lunes', short: 'Lun' }, { d: 2, label: 'Martes', short: 'Mar' }, { d: 3, label: 'Miércoles', short: 'Mié' }, { d: 4, label: 'Jueves', short: 'Jue' },
  { d: 5, label: 'Viernes', short: 'Vie' }, { d: 6, label: 'Sábado', short: 'Sáb' }, { d: 0, label: 'Domingo', short: 'Dom' },
];

export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const toClock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const dowOf = (date: string) => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); };

/** ¿Tiene el fisioterapeuta algún horario configurado? Si no, no se restringe por horario. */
export const isConfigured = (id: string, av: AvData) => av.schedules.some((s) => s.physiotherapistId === id && s.active) || av.extraHours.some((x) => x.physiotherapistId === id && x.status === 'authorized');

/** Tramos de trabajo de ese día (habitual + extras), unidos y ordenados. */
export function workRanges(id: string, date: string, av: AvData) {
  const dow = dowOf(date);
  const all = [
    ...av.schedules.filter((s) => s.physiotherapistId === id && s.active && s.kind !== 'free' && s.weekday === dow).map((s) => ({ s: toMin(s.startTime), e: toMin(s.endTime), extra: false })),
    ...av.extraHours.filter((x) => x.physiotherapistId === id && x.status === 'authorized' && x.date === date).map((x) => ({ s: toMin(x.startTime), e: toMin(x.endTime), extra: true })),
  ].sort((a, b) => a.s - b.s);
  const out: { s: number; e: number; extra: boolean }[] = [];
  for (const r of all) { const l = out[out.length - 1]; if (l && r.s <= l.e) { l.e = Math.max(l.e, r.e); l.extra = l.extra && r.extra; } else out.push({ ...r }); }
  return out;
}

/** Permisos activos que tocan ese día, recortados al día (minutos). */
export function permissionsOn(id: string, date: string, av: AvData) {
  const dayStart = new Date(`${date}T00:00:00-04:00`).getTime(), dayEnd = dayStart + 86400000;
  return av.permissions.filter((p) => p.physiotherapistId === id && p.active && new Date(p.startsAt).getTime() < dayEnd && new Date(p.endsAt).getTime() > dayStart)
    .map((p) => ({ id: p.id, s: Math.max(0, Math.round((new Date(p.startsAt).getTime() - dayStart) / 60000)), e: Math.min(1440, Math.round((new Date(p.endsAt).getTime() - dayStart) / 60000)), reason: p.reason || 'Permiso' }));
}

/** ¿Puede atender entre [from, to) minutos de ese día? */
export function coversBeyond(id: string, date: string, from: number, to: number, av: AvData, bh: BH) {
  const z = bizDay(date, bh);
  if (z.closedBy || z.unrestricted || !z.ranges.length || !isConfigured(id, av)) return false;
  return workRanges(id, date, av).some((r) => from >= r.s && to <= r.e);
}
export function canWork(id: string, date: string, from: number, to: number, av: AvData, bh?: BH) {
  // El horario propio del fisioterapeuta puede extender el del spa en un día en que el spa abre (p. ej. el spa figura hasta 18:00 y él atiende hasta 19:00).
  // Los cierres, feriados y días sin atención siguen mandando.
  if (bh && !bizOpen(date, from, to, bh) && !coversBeyond(id, date, from, to, av, bh)) return false;
  if (permissionsOn(id, date, av).some((p) => p.s < to && p.e > from)) return false;
  if (!isConfigured(id, av)) return true;
  return workRanges(id, date, av).some((r) => from >= r.s && to <= r.e);
}

/** Etiqueta para la cabecera: "Habitual 08:00–12:30 · 14:00–19:00" */
export function dayLabel(id: string, date: string, av: AvData) {
  if (!isConfigured(id, av)) return 'Sin horario configurado';
  const r = workRanges(id, date, av);
  return r.length ? r.map((x) => `${x.extra ? 'Extra ' : ''}${toClock(x.s)}–${toClock(x.e)}`).join(' · ') : 'No trabaja este día';
}

/* ── Horario de atención general del spa ── */
export type BH = { configured: boolean; intervalMinutes: number; weekly: { weekday: number; start: string; end: string }[]; exceptions: { date: string; type: 'closed' | 'special'; reason?: string; ranges: { start: string; end: string }[] }[]; holidays: { type: 'fixed' | 'special'; name: string; month?: number; day?: number; date?: string }[] };
export const EMPTY_BH: BH = { configured: false, intervalMinutes: 30, weekly: [], exceptions: [], holidays: [] };

export const holidayOn = (date: string, bh: BH) => { const m = Number(date.slice(5, 7)), d = Number(date.slice(8, 10)); return bh.holidays.find((h) => (h.type === 'special' ? h.date === date : h.month === m && h.day === d)); };

/** Atención general de una fecha: excepción > feriado > semana habitual. */
export function bizDay(date: string, bh: BH): { unrestricted: boolean; ranges: { s: number; e: number }[]; closedBy: string | null; special: string | null } {
  if (!bh.configured) return { unrestricted: true, ranges: [], closedBy: null, special: null };
  const ex = bh.exceptions.find((x) => x.date === date);
  if (ex?.type === 'special') return { unrestricted: false, ranges: ex.ranges.map((r) => ({ s: toMin(r.start), e: toMin(r.end) })), closedBy: null, special: ex.reason || 'Atención especial' };
  if (ex?.type === 'closed') return { unrestricted: false, ranges: [], closedBy: ex.reason ? `Cierre: ${ex.reason}` : 'Cierre puntual', special: null };
  const h = holidayOn(date, bh);
  if (h) return { unrestricted: false, ranges: [], closedBy: `Feriado: ${h.name}`, special: null };
  const dow = dowOf(date);
  return { unrestricted: false, ranges: bh.weekly.filter((w) => w.weekday === dow).map((w) => ({ s: toMin(w.start), e: toMin(w.end) })).sort((a, b) => a.s - b.s), closedBy: null, special: null };
}

/** Tramos libres (huecos) de [from,to) que no cubre la lista de rangos. */
export function gapsOf(ranges: { s: number; e: number }[], from: number, to: number) {
  const out: { s: number; e: number }[] = []; let cur = from;
  for (const r of [...ranges].sort((a, b) => a.s - b.s)) { if (r.s > cur) out.push({ s: cur, e: Math.min(r.s, to) }); cur = Math.max(cur, r.e); }
  if (cur < to) out.push({ s: cur, e: to });
  return out.filter((x) => x.e > x.s);
}
/** a menos b */
export function subtract(a: { s: number; e: number }[], b: { s: number; e: number }[]) {
  let out = a;
  for (const x of b) out = out.flatMap((r) => (x.e <= r.s || x.s >= r.e ? [r] : [{ s: r.s, e: Math.max(r.s, x.s) }, { s: Math.min(r.e, x.e), e: r.e }].filter((p) => p.e > p.s)));
  return out;
}
/** ¿El spa abre entre [from,to) ese día? */
export function bizOpen(date: string, from: number, to: number, bh: BH) {
  const b = bizDay(date, bh);
  return b.unrestricted || b.ranges.some((r) => from >= r.s && to <= r.e);
}
