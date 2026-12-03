'use client';
import { Icon } from '@/components/Icon';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Err } from '@/components/ui';
import { WEEK } from '@/lib/availability';
import { EMPTY_BH, type BH } from '@/lib/availability';
import { Select } from '@/components/Select';

type Range = { start: string; end: string };
type Exc = BH['exceptions'][number];
type Hol = BH['holidays'][number];
const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const todayStr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());
const dim = (m: number, y: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const wd = (h: Hol) => { const y = Number(todayStr().slice(0, 4)); const d = h.type === 'special' && h.date ? new Date(`${h.date}T12:00:00Z`) : new Date(Date.UTC(y, (h.month ?? 1) - 1, h.day ?? 1, 12)); const t = d.toLocaleDateString('es-BO', { weekday: 'short', timeZone: 'UTC' }).replace('.', ''); return t.charAt(0).toUpperCase() + t.slice(1); };

function RangeRow({ r, onChange, onDelete }: { r: Range; onChange: (r: Range) => void; onDelete: () => void }) {
  return (
    <div className="bh-range">
      <input className="input" type="time" required aria-label="Desde" title="Desde" value={r.start} onChange={(e) => onChange({ ...r, start: e.target.value })} /><i>a</i>
      <input className="input" type="time" required aria-label="Hasta" title="Hasta" value={r.end} onChange={(e) => onChange({ ...r, end: e.target.value })} />
      <button type="button" className="btn link icon-del" title="Eliminar tramo" aria-label="Eliminar tramo" onClick={onDelete}><Icon name="trash" size={16} /></button>
    </div>
  );
}

export function BusinessHoursForm() {
  const { can } = useAuth(); const canEdit = can('company', 'edit');
  const [interval, setInterval_] = useState(30);
  const [weekly, setWeekly] = useState<Record<number, Range[]>>({});
  const [exceptions, setExceptions] = useState<Exc[]>([]); const [holidays, setHolidays] = useState<Hol[]>([]);
  const [configured, setConfigured] = useState(true); const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false); const [loaded, setLoaded] = useState(false);

  const apply = (c: BH) => {
    setConfigured(c.configured); setInterval_(c.intervalMinutes);
    const w: Record<number, Range[]> = {}; for (const x of c.weekly) (w[x.weekday] ??= []).push({ start: x.start, end: x.end });
    setWeekly(w); setExceptions(c.exceptions); setHolidays(c.holidays); setLoaded(true);
  };
  useEffect(() => { api('/business-hours').then(apply).catch((e) => { setErr(e.message); setLoaded(true); }); }, []);

  const setRanges = (d: number, r: Range[]) => setWeekly((w) => ({ ...w, [d]: r }));
  const payload = useMemo(() => ({
    intervalMinutes: interval,
    weekly: WEEK.flatMap((w) => (weekly[w.d] ?? []).map((r) => ({ weekday: w.d, ...r }))),
    exceptions: exceptions.map((x) => ({ ...x, ranges: x.type === 'special' ? x.ranges : [] })),
    holidays,
  }), [interval, weekly, exceptions, holidays]);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setOk(''); setBusy(true);
    try { apply(await api('/business-hours', { method: 'PUT', body: payload })); setOk('Horarios de atención guardados. La agenda ya los aplica.'); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  const upExc = (i: number, p: Partial<Exc>) => setExceptions((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const upHol = (i: number, p: Partial<Hol>) => setHolidays((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const nextFreeDate = () => { const d = new Date(`${todayStr()}T12:00:00Z`); for (let i = 0; i < 370; i++) { const v = d.toISOString().slice(0, 10); if (!exceptions.some((x) => x.date === v)) return v; d.setUTCDate(d.getUTCDate() + 1); } return todayStr(); };
  if (!loaded) return <div className="muted">Cargando…</div>;

  return (
    <form onSubmit={save} className="stack bh">
      {!configured && <div className="bh-note">Aún no definiste el horario de atención: mientras tanto la agenda no restringe días ni horas del spa. Configúralo y guarda para activarlo.</div>}
      <div className="card bh-toolbar">
        <label><span className="f">Intervalo de la agenda</span><Select className="input" disabled={!canEdit} value={interval} onChange={(e) => setInterval_(Number(e.target.value))}>{[10, 15, 20, 30, 45, 60].map((v) => <option key={v} value={v}>{v} minutos</option>)}</Select></label>
        <p className="muted small"><b>¿Cómo funciona?</b> Este horario establece cuándo abre y cierra el spa. Los horarios, pausas y permisos de cada fisioterapeuta se configuran en <b>Fisioterapeutas → Disponibilidad</b> y se aplican dentro de este horario.</p>
      </div>

      <section className="card">
        <div className="row between wrap"><div><span className="eyebrow">01 · SEMANA HABITUAL</span><h3 style={{ margin: 0 }}>Horario semanal</h3><p className="muted small" style={{ margin: '4px 0 0' }}>Activa cada día y agrega uno o más tramos de atención general.</p></div>
          {canEdit && <button type="button" className="btn" onClick={() => setWeekly((w) => ({ ...w, 2: (w[1] ?? []).map((r) => ({ ...r })), 3: (w[1] ?? []).map((r) => ({ ...r })), 4: (w[1] ?? []).map((r) => ({ ...r })), 5: (w[1] ?? []).map((r) => ({ ...r })) }))}>Copiar lunes a viernes</button>}</div>
        <div className="bh-week">{WEEK.map((w) => {
          const rs = weekly[w.d] ?? [], open = rs.length > 0;
          return (
            <article key={w.d} className={`bh-day${open ? ' open' : ''}`}>
              <div className="bh-dayhead">
                <label className="bh-switch" title={open ? 'Desactivar día' : 'Activar día'}><input type="checkbox" disabled={!canEdit} checked={open} onChange={() => setRanges(w.d, open ? [] : [{ start: '08:00', end: w.d === 6 ? '12:00' : '18:00' }])} /><span>{open ? '✓' : ''}</span></label>
                <div><b>{w.label}</b><small>{open ? `${rs.length} ${rs.length === 1 ? 'tramo' : 'tramos'}` : 'Sin atención'}</small></div>
              </div>
              <div className="bh-ranges">
                {open ? rs.map((r, i) => <RangeRow key={i} r={r} onChange={(n) => setRanges(w.d, rs.map((x, k) => (k === i ? n : x)))} onDelete={() => setRanges(w.d, rs.filter((_, k) => k !== i))} />) : <span className="bh-closed">Cerrado todo el día</span>}
                {open && canEdit && <button type="button" className="btn sm" onClick={() => setRanges(w.d, [...rs, { start: rs.at(-1)?.end ?? '14:00', end: '18:00' }])}>＋ Agregar tramo</button>}
              </div>
            </article>
          );
        })}</div>
      </section>

      <section className="card">
        <div className="row between wrap"><div><span className="eyebrow">02 · CAMBIOS POR FECHA</span><h3 style={{ margin: 0 }}>Horarios especiales y cierres puntuales</h3><p className="muted small" style={{ margin: '4px 0 0' }}>Habilita un domingo o un feriado, modifica una jornada o cierra una fecha específica.</p></div>
          {canEdit && <button type="button" className="btn primary" onClick={() => setExceptions((l) => [...l, { date: nextFreeDate(), type: 'closed', reason: '', ranges: [] }])}>+ Nueva excepción</button>}</div>
        {exceptions.length ? <div className="stack" style={{ gap: 10, marginTop: 12 }}>{exceptions.map((x, i) => (
          <article key={i} className={`bh-exc bh-exc--${x.type}`}>
            <div className="bh-exc-main">
              <label><span className="f">Fecha</span><input className="input" type="date" required disabled={!canEdit} value={x.date} onChange={(e) => upExc(i, { date: e.target.value })} /></label>
              <label><span className="f">Tipo</span><Select className="input" disabled={!canEdit} value={x.type} onChange={(e) => { const type = e.target.value as Exc['type']; upExc(i, { type, ranges: type === 'special' ? (x.ranges.length ? x.ranges : [{ start: '08:00', end: '12:00' }]) : [] }); }}><option value="closed">Cierre puntual</option><option value="special">Atención especial</option></Select></label>
              <label className="grow"><span className="f">Motivo</span><input className="input" maxLength={180} disabled={!canEdit} placeholder="Ej. Mantenimiento" value={x.reason ?? ''} onChange={(e) => upExc(i, { reason: e.target.value })} /></label>
              {canEdit && <button type="button" className="btn link icon-del" title="Eliminar" aria-label="Eliminar" onClick={() => setExceptions((l) => l.filter((_, k) => k !== i))}><Icon name="trash" size={16} /></button>}
            </div>
            {x.type === 'special' && <div className="bh-ranges">{x.ranges.map((r, k) => <RangeRow key={k} r={r} onChange={(n) => upExc(i, { ranges: x.ranges.map((y, j) => (j === k ? n : y)) })} onDelete={() => upExc(i, { ranges: x.ranges.filter((_, j) => j !== k) })} />)}
              {canEdit && <button type="button" className="btn sm" onClick={() => upExc(i, { ranges: [...x.ranges, { start: x.ranges.at(-1)?.end ?? '14:00', end: '18:00' }] })}>＋ Agregar tramo especial</button>}</div>}
          </article>
        ))}</div> : <div className="bh-empty"><b>No hay excepciones registradas</b><span>El horario semanal se aplicará hasta que agregues un cierre o una apertura especial.</span></div>}
      </section>

      <section className="card">
        <div className="row between wrap"><div><span className="eyebrow">03 · CALENDARIO ANUAL</span><h3 style={{ margin: 0 }}>Feriados por mes</h3><p className="muted small" style={{ margin: '4px 0 0' }}>Los fijos se repiten cada año; los especiales (Carnaval, etc.) se registran para el año que correspondan. En un feriado no se pueden agendar citas, salvo que registres una atención especial para esa fecha.</p></div>
          {canEdit && <div className="row"><button type="button" className="btn" onClick={() => setHolidays((l) => [...l, { type: 'fixed', name: '', month: new Date().getMonth() + 1, day: 1 }])}>+ Feriado fijo</button><button type="button" className="btn primary" onClick={() => setHolidays((l) => [...l, { type: 'special', name: '', date: todayStr() }])}>+ Feriado especial</button></div>}</div>
        <div className="bh-hcols">
        {(['fixed', 'special'] as const).map((type) => {
          const items = holidays.map((h, i) => ({ h, i })).filter(({ h }) => h.type === type);
          return (
            <div key={type} className={`bh-hgroup bh-hgroup--${type}`}>
              <header><div><span>{type === 'fixed' ? 'CALENDARIO PERMANENTE' : 'FECHAS VARIABLES'}</span><h4>{type === 'fixed' ? 'Feriados fijos' : 'Feriados especiales'}</h4><small>{type === 'fixed' ? 'Se repiten cada año.' : 'Son fechas que pueden cambiar cada año.'}</small></div><b>{items.length}</b></header>
              {items.length ? <div className="bh-months">{MONTHS.map((mn, mi) => {
                const inMonth = items.filter(({ h }) => (type === 'fixed' ? h.month === mi + 1 : Number(h.date?.slice(5, 7)) === mi + 1)).sort((a, b) => (type === 'fixed' ? (a.h.day ?? 0) - (b.h.day ?? 0) : String(a.h.date).localeCompare(String(b.h.date))));
                if (!inMonth.length) return null;
                return (
                  <article key={mn} className="bh-month"><header><b>{mn}</b><span>{inMonth.length}</span></header>
                    {inMonth.map(({ h, i }) => {
                      const y = h.type === 'special' ? Number(h.date?.slice(0, 4)) : Number(todayStr().slice(0, 4));
                      const m = h.type === 'special' ? Number(h.date?.slice(5, 7)) : h.month ?? 1;
                      const d = h.type === 'special' ? Number(h.date?.slice(8, 10)) : h.day ?? 1;
                      const setDate = (yy: number, mm: number, dd: number) => { const day = Math.min(Math.max(dd, 1), dim(mm, yy)); if (h.type === 'special') upHol(i, { date: `${String(yy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(day).padStart(2, '0')}` }); else upHol(i, { month: mm, day }); };
                      return (
                        <div key={i} className="bh-hol">
                          <label className="bh-name"><span className="f">Nombre del feriado</span><input className="input" required maxLength={150} disabled={!canEdit} placeholder="Ej. Navidad" value={h.name} onChange={(e) => upHol(i, { name: e.target.value })} /></label>
                          <label><span className="f">Día <b>{wd(h)}</b></span><input className="input bh-num" type="number" min={1} max={dim(m, y)} disabled={!canEdit} value={d} onChange={(e) => setDate(y, m, Number(e.target.value))} /></label>
                          <label><span className="f">Mes</span><Select className="input" disabled={!canEdit} value={m} onChange={(e) => setDate(y, Number(e.target.value), d)}>{MONTHS.map((n, k) => <option key={n} value={k + 1}>{n}</option>)}</Select></label>
                          {h.type === 'special' && <label><span className="f">Año</span><input className="input bh-num" type="number" min={2000} max={2100} disabled={!canEdit} value={y} onChange={(e) => setDate(Number(e.target.value), m, d)} /></label>}
                          {canEdit && <button type="button" className="btn link icon-del" title="Eliminar" aria-label="Eliminar" onClick={() => setHolidays((l) => l.filter((_, k) => k !== i))}><Icon name="trash" size={16} /></button>}
                        </div>
                      );
                    })}
                  </article>
                );
              })}</div> : <div className="bh-empty small">Aún no agregaste feriados de este tipo.</div>}
            </div>
          );
        })}
        </div>
      </section>

      <Err msg={err} />{ok && <div className="ok-box" role="status">{ok}</div>}
      <div className="row between wrap bh-footer"><p className="muted small" style={{ margin: 0 }}>La disponibilidad individual y los permisos de cada fisioterapeuta siguen aplicándose dentro de estos horarios.</p>{canEdit && <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar configuración'}</button>}</div>
    </form>
  );
}
