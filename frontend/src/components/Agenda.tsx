'use client';
import { isLate, stLabel } from '@/lib/unclosed';
import { WhatsAppConfirm } from '@/components/WhatsAppConfirm';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FormModal } from '@/components/CrudTable';
import { ApptSlots } from '@/components/ApptSlots';
import { PhysioCard, PhysioAvatarButton } from '@/components/PhysioCard';
import { AppointmentActions } from '@/components/AppointmentActions';
import { APPT_FIELDS } from '@/components/patient/tabs3';
import { Modal } from '@/components/ui';
import { dowOf } from '@/lib/availability';
import { EMPTY_AV, EMPTY_BH, bizDay, canWork, dayLabel, gapsOf, holidayOn, isConfigured, permissionsOn, subtract, toClock, toMin, workRanges, type AvData, type BH } from '@/lib/availability';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { L, apptSvc, fmtDateTime, fmtTime } from '@/lib/format';
import { Select } from '@/components/Select';

type Mode = 'day' | 'week' | 'month';
const DEF_START = 8 * 60, DEF_END = 20 * 60, STEP = 30, SLOT_H = 48;
const PALETTE = ['#0d9488', '#6366f1', '#f59e0b', '#ec4899', '#0ea5e9', '#84cc16', '#a855f7', '#ef4444'];
const STATUS: [string, string][] = [['', 'Todos'], ['scheduled', 'Programada'], ['confirmed', 'Confirmada'], ['attended', 'Asistió'], ['cancelled', 'Cancelada'], ['no_show', 'No asistió']];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const weekStart = (s: string) => { const d = parse(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const mins = (v: string) => { const d = new Date(v); return d.getHours() * 60 + d.getMinutes(); };
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const hm = (v: string) => clock(mins(v));
const pName = (r: any) => `${r.patient?.firstName ?? ''} ${r.patient?.lastName ?? ''}`.trim();
const initials = (n: string) => n.replace(/^Lic\.\s*/i, '').split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const longDay = (s: string) => cap(parse(s).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));

export function Agenda() {
  const { can, user } = useAuth();
  const [mode, setMode] = useState<Mode>('week');
  const [date, setDate] = useState(iso(new Date()));
  const [status, setStatus] = useState(''); const [created, setCreated] = useState<any>(null);
  const [ph, setPh] = useState(user?.physiotherapistId ?? '');
  // por defecto, la agenda del fisioterapeuta de la cuenta (aunque el usuario termine de cargar después); luego puede cambiar a «Todos» u otro colega
  const phInit = useRef(!!user?.physiotherapistId);
  useEffect(() => { if (!phInit.current && user?.physiotherapistId) { phInit.current = true; setPh(user.physiotherapistId); } }, [user?.physiotherapistId]);
  const [rows, setRows] = useState<any[]>([]);
  const [physios, setPhysios] = useState<any[]>([]); const [card, setCard] = useState<any>();
  const [sel, setSel] = useState<any>();
  const [neu, setNeu] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [av, setAv] = useState<AvData>(EMPTY_AV); const [bh, setBh] = useState<BH>(EMPTY_BH);
  const today = iso(new Date());

  const range = useMemo(() => {
    if (mode === 'day') return [date, addDays(date, 1)];
    if (mode === 'week') { const s = weekStart(date); return [s, addDays(s, 7)]; }
    const first = `${date.slice(0, 7)}-01`; const s = weekStart(first); return [s, addDays(s, 42)];
  }, [mode, date]);

  const load = useCallback(() => {
    setBusy(true);
    return api('/appointments', { query: { from: parse(range[0]).toISOString(), to: parse(range[1]).toISOString(), physiotherapistId: ph || undefined, limit: 500 } })
      .then((r) => setRows(r.data)).finally(() => setBusy(false));
  }, [range, ph]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api('/availability').then(setAv).catch(() => {}); api('/business-hours').then(setBh).catch(() => {}); }, []);
  const loadPhysios = useCallback(() => { api('/physiotherapists', { query: { active: true } }).then((r) => setPhysios(r.data)).catch(() => {}); }, []);
  useEffect(() => { loadPhysios(); }, [loadPhysios]);

  const color = useCallback((id: any) => { const i = physios.findIndex((p) => p.id === id); return PALETTE[(i < 0 ? 0 : i) % PALETTE.length]; }, [physios]);
  const shown = useMemo(() => rows.filter((r) => !status || r.status === status), [rows, status]);
  const byDay = useMemo(() => { const m = new Map<string, any[]>(); for (const r of shown) { const k = iso(new Date(r.startsAt)); m.set(k, [...(m.get(k) ?? []), r]); } for (const v of m.values()) v.sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt)); return m; }, [shown]);
  const dayRows = byDay.get(date) ?? [];
  const staff = ph ? physios.filter((p) => String(p.id) === ph) : physios;

  const go = (n: number) => { const d = parse(date); if (mode === 'month') { d.setDate(1); d.setMonth(d.getMonth() + n); } else d.setDate(d.getDate() + (mode === 'week' ? 7 : 1) * n); setDate(iso(d)); };
  const title = mode === 'month' ? cap(parse(date).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' }))
    : mode === 'week' ? `${parse(weekStart(date)).toLocaleDateString('es-BO', { day: 'numeric', month: 'short' })} – ${parse(addDays(weekStart(date), 6)).toLocaleDateString('es-BO', { day: 'numeric', month: 'short', year: 'numeric' })}` : longDay(date);
  const sub = mode === 'month' ? 'Vista mensual' : mode === 'week' ? 'Agenda semanal' : 'Agenda diaria por especialista';
  const isCurrent = mode === 'day' ? date === today : mode === 'week' ? weekStart(date) === weekStart(today) : date.slice(0, 7) === today.slice(0, 7);
  const canCreate = can('appointments', 'create');

  const Card = ({ r }: { r: any }) => (
    <article className={`ag-card ag-${r.status}${isLate(r) ? ' ag-late' : ''}`} style={{ '--c': color(r.physiotherapistId) } as CSSProperties} onClick={() => setSel(r)}>
      <header><strong>{hm(r.startsAt)}–{hm(r.endsAt)}</strong><span>{stLabel(r, L.appointment)}</span></header>
      <h3>{pName(r)}</h3>
      <p>{apptSvc(r)}</p>
      <footer>{r.physiotherapist ? <PhysioAvatarButton physio={r.physiotherapist} size={22} onOpen={setCard} className="ag-card-av" /> : <i />}<span>{r.physiotherapist?.fullName}</span><span className="ag-card-wa"><WhatsAppButton phone={r.patient?.phone} firstName={r.patient?.firstName} lastName={r.patient?.lastName} appointment={{ startsAt: r.startsAt, service: r.treatment?.name }} /></span></footer>
    </article>
  );

  const biz = bizDay(date, bh);
  let START = DEF_START, END = DEF_END;
  if (!biz.unrestricted && biz.ranges.length) {
    // La grilla muestra exactamente el horario de atención del spa de ese día
    START = Math.floor(Math.min(...biz.ranges.map((r) => r.s)) / STEP) * STEP; END = Math.ceil(Math.max(...biz.ranges.map((r) => r.e)) / STEP) * STEP;
    // y se amplía si un fisioterapeuta tiene disponibilidad antes o después (su horario propio se refleja en la agenda)
    if (mode === 'day') for (const p of staff) if (isConfigured(p.id, av)) for (const r of workRanges(p.id, date, av)) { START = Math.min(START, Math.floor(r.s / STEP) * STEP); END = Math.max(END, Math.ceil(r.e / STEP) * STEP); }
  } else if (mode === 'day') {
    for (const p of staff) for (const r of workRanges(p.id, date, av)) { START = Math.min(START, Math.floor(r.s / 60) * 60); END = Math.max(END, Math.ceil(r.e / 60) * 60); }
  }
  // Citas ya existentes fuera de horario: se amplía para no ocultarlas
  if (mode === 'day') for (const r of dayRows) { START = Math.min(START, Math.floor(mins(r.startsAt) / STEP) * STEP); END = Math.max(END, Math.ceil(mins(r.endsAt) / STEP) * STEP); }
  const slots = Array.from({ length: (END - START) / STEP }, (_, i) => START + i * STEP);
  // Tramos en los que el fisioterapeuta no atiende (fuera de horario / pausas) y permisos
  const offRanges = (id: string) => {
    // Fuera del horario del spa, salvo donde este fisioterapeuta tiene su propio horario
    const bizGaps0 = biz.unrestricted ? [] : gapsOf(biz.ranges, START, END);
    const bizGaps = isConfigured(id, av) && !biz.closedBy && biz.ranges.length ? subtract(bizGaps0, workRanges(id, date, av)) : bizGaps0;
    const out: { s: number; e: number; label: string }[] = bizGaps.map((g) => ({ ...g, label: 'Sin atención general' }));
    if (isConfigured(id, av)) {
      const work = workRanges(id, date, av);
      for (const g of subtract(gapsOf(work, START, END), bizGaps)) {
        const brk = av.schedules.find((x) => x.physiotherapistId === id && x.active && x.weekday === dowOf(date) && toClock(g.e) === x.startTime)?.breakReason;
        const free = av.schedules.some((x) => x.physiotherapistId === id && x.active && x.kind === 'free' && x.weekday === dowOf(date) && toMin(x.startTime) < g.e && toMin(x.endTime) > g.s);
        out.push({ ...g, label: free ? 'Hora libre' : brk || (work.length ? 'No disponible' : 'No trabaja') });
      }
    }
    return out;
  };
  const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
  const isPast = (m: number) => date < today || (date === today && m + STEP <= nowMin);
  const free = (id: string, m: number) => !isPast(m) && canWork(id, date, m, m + STEP, av, bh) && !dayRows.some((r) => r.physiotherapistId === id && !['cancelled', 'no_show'].includes(r.status) && mins(r.startsAt) < m + STEP && mins(r.endsAt) > m);
  const open = (id: number, m: number) => { const d = parse(date); d.setHours(0, m, 0, 0); setNeu({ physiotherapistId: id, startsAt: d.toISOString() }); };

  return (
    <div className="ag">
      <div className="ag-bar" aria-busy={busy}>
        <div className="ag-row">
          <div className="ag-switch">{(['day', 'week', 'month'] as Mode[]).map((m) => <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m === 'day' ? 'Día' : m === 'week' ? 'Semana' : 'Mes'}</button>)}</div>
          <Select className="ag-sel" aria-label="Filtrar por especialista" value={ph} onChange={(e) => setPh(e.target.value)}><option value="">Todos los especialistas</option>{physios.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</Select>
          {canCreate && <button className="btn primary ag-new" onClick={() => setNeu({ startsAt: undefined })}>+ Nueva cita</button>}
        </div>
        <div className="ag-filters">{STATUS.map(([v, l]) => <button key={v || 'all'} className={`ag-f ag-f-${v || 'all'}${status === v ? ' on' : ''}`} onClick={() => setStatus(v)}>{l}</button>)}</div>
      </div>
      {mode === 'day' && canCreate && <p className="ag-help">Pulsa un espacio libre para crear una cita con ese profesional y horario. Solo se habilitan horarios disponibles y futuros.</p>}

      <div className={`ag-layout${mode === 'day' ? ' ag-layout--day' : ''}`}>
        <section className="ag-panel">
          <header className="ag-head">
            <button type="button" className="ag-arrow" onClick={() => go(-1)} aria-label="Periodo anterior" title="Anterior"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
            <div className="ag-title">
              <h2>{title}{mode === 'day' && date === today && <span className="ag-hoy">Hoy</span>}</h2>
              <small>{sub}</small>
              {!isCurrent && <button type="button" className="ag-back" onClick={() => setDate(today)}>Volver a hoy</button>}
            </div>
            <button type="button" className="ag-arrow" onClick={() => go(1)} aria-label="Periodo siguiente" title="Siguiente"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>
          </header>

          {mode === 'month' && (
            <div className="ag-month">
              {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => <span className="ag-wd" key={d}>{d}</span>)}
              {Array.from({ length: 42 }, (_, i) => addDays(range[0], i)).map((d) => {
                const items = byDay.get(d) ?? []; const z = bizDay(d, bh);
                const tone = z.closedBy ? (z.closedBy.startsWith('Feriado') ? ' hol-f' : ' hol-c') : z.special ? ' hol-s' : '';
                return (
                  <button key={d} title={z.closedBy ?? z.special ?? undefined} className={`ag-md${d === date ? ' sel' : ''}${d === today ? ' today' : ''}${d.slice(0, 7) !== date.slice(0, 7) ? ' out' : ''}${tone}`} onClick={() => setDate(d)}>
                    <b>{Number(d.slice(-2))}</b>
                    <span className="ag-dots">{items.slice(0, 4).map((it) => <i key={it.id} className={`st-${it.status}`} />)}{items.length > 4 && <small>+{items.length - 4}</small>}</span>
                  </button>
                );
              })}
            </div>
          )}
          {mode === 'month' && bh.configured && <div className="ag-legend2"><span><i className="hol-f" />Feriado</span><span><i className="hol-c" />Cierre / mantenimiento</span><span><i className="hol-s" />Atención especial</span></div>}

          {mode === 'week' && (
            <div className="ag-week">
              {Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i)).map((d) => {
                const items = byDay.get(d) ?? [];
                return (
                  <section key={d} className={d === date ? 'sel' : ''}>
                    <button className={`ag-wday${d === today ? ' today' : ''}${bizDay(d, bh).closedBy ? ' closed' : ''}`} onClick={() => setDate(d)}>{parse(d).toLocaleDateString('es-BO', { weekday: 'short', day: '2-digit' })}{bizDay(d, bh).closedBy && <small>{bizDay(d, bh).closedBy!.replace(/^(Feriado|Cierre): /, '')}</small>}</button>
                    <div>{items.map((r) => <Card key={r.id} r={r} />)}</div>
                    {!items.length && <span className="ag-none">Sin citas</span>}
                  </section>
                );
              })}
            </div>
          )}

          {mode === 'day' && (
            biz.closedBy ? <div className="ag-closed"><b>{biz.closedBy.startsWith('Feriado') ? '🎉' : '🔒'} {biz.closedBy}</b><span>El spa no atiende este día; no se pueden agendar citas.</span></div>
            : !staff.length ? <div className="ag-empty">No hay especialistas disponibles para mostrar.</div> : (
              <div className="ag-board" style={{ '--n': staff.length, '--rows': slots.length, '--h': `${SLOT_H}px` } as CSSProperties}>
                <div className="ag-bh ag-corner">Hora</div>
                {staff.map((p) => (
                  <div className="ag-bh ag-spec" key={p.id} style={{ '--c': color(p.id) } as CSSProperties}>
                    <PhysioAvatarButton physio={p} size={44} onOpen={setCard} className="ag-spec-av" />
                    <div><strong>{p.fullName}</strong><small>{p.specialties?.[0] ?? 'Fisioterapia'} · {dayLabel(p.id, date, av)}</small></div>
                  </div>
                ))}
                <div className="ag-times">{slots.map((m) => <span key={m}>{clock(m)}</span>)}<span className="ag-times-end">{clock(END)}</span></div>
                {staff.map((p) => (
                  <div className="ag-col" key={p.id}>
                    {canCreate && slots.map((m) => free(p.id, m) && (
                      <button key={m} className="ag-slot" style={{ top: ((m - START) / STEP) * SLOT_H, height: SLOT_H }} aria-label={`Crear cita con ${p.fullName} a las ${clock(m)}`} onClick={() => open(p.id, m)}><span>+ Crear cita · {clock(m)}</span></button>
                    ))}
                    {offRanges(p.id).map((x) => <div key={`off-${x.s}`} className="ag-off" style={{ top: ((x.s - START) / STEP) * SLOT_H, height: ((x.e - x.s) / STEP) * SLOT_H }}><span><b>{x.label}</b><small>{toClock(x.s)}–{toClock(x.e)}</small></span></div>)}
                    {permissionsOn(p.id, date, av).map((x) => { const s0 = Math.max(x.s, START), e0 = Math.min(x.e, END); return e0 > s0 ? <div key={`pm-${x.id}`} className="ag-perm" style={{ top: ((s0 - START) / STEP) * SLOT_H, height: ((e0 - s0) / STEP) * SLOT_H }}><span><b>{x.reason}</b><small>Permiso · {toClock(s0)}–{toClock(e0)}</small></span></div> : null; })}
                    {dayRows.filter((r) => r.physiotherapistId === p.id).map((r) => {
                      const s = Math.max(mins(r.startsAt), START), e = Math.min(mins(r.endsAt), END);
                      return (
                        <div key={r.id} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(r); } }} className={`ag-tl ag-${r.status}${isLate(r) ? ' ag-late' : ''}`} style={{ '--c': color(p.id), top: ((s - START) / STEP) * SLOT_H, height: Math.max(42, ((e - s) / STEP) * SLOT_H - 4) } as CSSProperties} title={`${pName(r)} · ${fmtTime(r.startsAt)}–${fmtTime(r.endsAt)}`} onClick={() => setSel(r)}>
                          <time>{hm(r.startsAt)}–{hm(r.endsAt)}</time><strong>{pName(r)}</strong><span>{apptSvc(r)}</span>
                        <span className="ag-tl-wa"><WhatsAppButton phone={r.patient?.phone} firstName={r.patient?.firstName} lastName={r.patient?.lastName} appointment={{ startsAt: r.startsAt, service: r.treatment?.name }} /></span></div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )
          )}

          <footer className="ag-legend">{STATUS.slice(1).map(([v, l]) => <span key={v}><i className={`st-${v}`} />{l}</span>)}</footer>
        </section>

        {mode !== 'day' && (
          <aside className="ag-side">
            <header><span>{dayRows.length ? `${dayRows.length} cita${dayRows.length > 1 ? 's' : ''}` : 'Sin citas'}</span><h2>{longDay(date)}</h2></header>
            <div className="ag-side-body">
              {(() => { const z = bizDay(date, bh); if (z.closedBy) { const [k, ...r] = z.closedBy.split(': '); return <div className={`ag-note ${k === 'Feriado' ? 'hol-f' : 'hol-c'}`}><b>{k === 'Feriado' || k === 'Cierre' ? k : 'Cierre'}</b><span>{r.join(': ') || z.closedBy}</span><small>No se pueden agendar citas.</small></div>; } if (z.special) return <div className="ag-note hol-s"><b>Atención especial</b><span>{z.special}</span><small>{z.ranges.map((x) => `${toClock(x.s)}–${toClock(x.e)}`).join(' · ')}</small></div>; return null; })()}
              {dayRows.length ? dayRows.map((r) => <Card key={r.id} r={r} />) : <div className="ag-free"><h3>Día libre</h3><p>No hay citas programadas.</p></div>}
            </div>
          </aside>
        )}
      </div>

      {sel && (
        <Modal title="Detalle de la cita" onClose={() => setSel(undefined)}>
          <dl className="dl">
            <dt>Paciente</dt><dd><Link href={`/patients/${sel.patientId}`}>{pName(sel)}</Link></dd>
            <dt>Horario</dt><dd>{fmtDateTime(sel.startsAt)} – {fmtTime(sel.endsAt)}</dd><dt>Tratamiento</dt><dd>{apptSvc(sel, '—')}</dd>
            <dt>Fisioterapeuta</dt><dd>{sel.physiotherapist?.fullName}</dd><dt>Estado</dt><dd>{stLabel(sel, L.appointment)}</dd>
            {sel.cancelReason && <><dt>Motivo cancelación</dt><dd>{sel.cancelReason}</dd></>}<dt>Notas</dt><dd>{sel.notes || '—'}</dd>
          </dl>
          <div className="row wrap" style={{ marginTop: 14 }}><AppointmentActions row={sel} reload={() => { setSel(undefined); load(); }} /></div>
        </Modal>
      )}
      {neu && <FormModal title="Nueva cita" fields={APPT_FIELDS} wide notes={(v, set) => <ApptSlots values={v} set={set} />} initial={neu.startsAt ? neu : undefined} onSubmit={async (b) => { const r = await api('/appointments', { method: 'POST', body: b }); load(); setCreated(r); }} onClose={() => setNeu(null)} />}
      {created && <WhatsAppConfirm appt={created} onClose={() => setCreated(null)} />}
      {card && <PhysioCard physio={card} onClose={() => setCard(undefined)} onChanged={() => { loadPhysios(); load(); }} />}
    </div>
  );
}
