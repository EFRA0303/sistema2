'use client';
import { Icon } from '@/components/Icon';
import { Avatar } from '@/components/Avatar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Err, Modal, Pill, Tabs } from '@/components/ui';
import { EMPTY_AV, EMPTY_BH, WEEK, dowOf, isConfigured, toClock, toMin, type AvData, type BH, type Extra, type Perm } from '@/lib/availability';
import { Select } from '@/components/Select';

type Sub = 'regular' | 'extra' | 'permissions';
const initials = (n: string) => n.replace(/^Lic\.\s*/i, '').split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const dateLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dtLabel = (v: string) => new Date(v).toLocaleString('es-BO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/La_Paz' });
const toInput = (v: string) => new Date(new Date(v).getTime() - 4 * 3600000).toISOString().slice(0, 16); // hora de Bolivia
const fromInput = (v: string) => new Date(`${v}:00-04:00`).toISOString();

function Person({ p }: { p: any }) { return <div className="av-person"><Avatar kind="physiotherapists" id={p.id} photoAt={p.photoAt} name={p.fullName} size={36} /><span><b>{p.fullName}</b><small>{p.specialties?.[0] ?? 'Fisioterapia'}</small></span></div>; }

const defaultInterval = (av: AvData) => { const b = av.schedules.flatMap((x) => [toMin(x.startTime), toMin(x.endTime)]); return [120, 60, 30].find((v) => b.every((m) => m % v === 0)) ?? 30; };
/* ── Horarios habituales: grilla por intervalo visual (clic en un recuadro = cambia su estado) ── */
type St = 'w' | 'f' | 'n'; // w = Disponible · f = Hora libre · n = No disponible
const ATOM = 15, N_ATOMS = 96;
const STATE_LABEL: Record<St, string> = { w: 'Disponible', f: 'Hora libre', n: 'No disponible' };
const NEXT: Record<St, St> = { w: 'f', f: 'n', n: 'w' };
const emptyWeek = (): St[][] => Array.from({ length: 7 }, () => Array<St>(N_ATOMS).fill('n'));
function atomsFrom(id: string, av: AvData): St[][] {
  const wk = emptyWeek();
  const rows = av.schedules.filter((x) => x.physiotherapistId === id && x.active);
  for (const kind of ['free', 'work']) rows.filter((x) => (x.kind === 'free' ? 'free' : 'work') === kind).forEach((x) => {
    for (let i = Math.floor(toMin(x.startTime) / ATOM); i < Math.ceil(toMin(x.endTime) / ATOM) && i < N_ATOMS; i++) wk[x.weekday][i] = kind === 'free' ? 'f' : 'w';
  });
  return wk;
}
function rowsFrom(wk: St[][]) {
  const out: { weekday: number; startTime: string; endTime: string; kind: string }[] = [];
  wk.forEach((day, weekday) => { let i = 0; while (i < N_ATOMS) { const st = day[i]; let j = i; while (j < N_ATOMS && day[j] === st) j++; if (st !== 'n') out.push({ weekday, startTime: toClock(i * ATOM), endTime: toClock(Math.min(1440, j * ATOM) % 1440 || 1440).replace('24:00', '23:59'), kind: st === 'f' ? 'free' : 'work' }); i = j; } });
  return out;
}

function ConfigWeekModal({ physios, onApply, onClose }: { physios: any[]; onApply: (ids: string[], days: number[], from: string, to: string, st: St) => void; onClose: () => void }) {
  const [ids, setIds] = useState<string[]>(physios.map((p) => p.id)); const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [from, setFrom] = useState('08:00'); const [to, setTo] = useState('18:00'); const [st, setSt] = useState<St>('w');
  const tog = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);
  const bad = toMin(to) <= toMin(from) || !ids.length || !days.length;
  return (
    <Modal title="Configurar semana" onClose={onClose}>
      <div className="stack">
        <p className="muted small" style={{ margin: 0 }}>Aplica un estado a varios días de una vez. Los cambios se ven en la grilla y se guardan al presionar «Guardar cambios».</p>
        <div><label className="f">Especialistas</label><div className="av-days">{physios.map((p) => <label key={p.id} className={ids.includes(p.id) ? 'on' : ''}><input type="checkbox" checked={ids.includes(p.id)} onChange={() => setIds((l) => tog(l, p.id))} />{p.fullName}</label>)}</div></div>
        <div><label className="f">Días</label><div className="av-days">{WEEK.map((w) => <label key={w.d} className={days.includes(w.d) ? 'on' : ''}><input type="checkbox" checked={days.includes(w.d)} onChange={() => setDays((l) => tog(l, w.d))} />{w.short}</label>)}</div></div>
        <div className="form">
          <div><label className="f">Desde</label><input className="input" type="time" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="f">Hasta</label><input className="input" type="time" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <div className="full"><label className="f">Estado</label><div className="av-days">{(['w', 'f', 'n'] as St[]).map((v) => <label key={v} className={st === v ? 'on' : ''}><input type="radio" name="st" checked={st === v} onChange={() => setSt(v)} />{STATE_LABEL[v]}</label>)}</div></div>
        </div>
        {toMin(to) <= toMin(from) && <small style={{ color: 'var(--warn)' }}>La hora final debe ser posterior a la inicial.</small>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={bad} onClick={() => { onApply(ids, days, from, to, st); onClose(); }}>Aplicar a la grilla</button></div>
      </div>
    </Modal>
  );
}

function ScheduleGrid({ physios, av, bh, canEdit, onSaved, iv, setIv, cfg, setCfg }: { physios: any[]; av: AvData; bh: BH; canEdit: boolean; onSaved: () => void; iv: number; setIv: (v: number) => void; cfg: boolean; setCfg: (v: boolean) => void }) {
  const [draft, setDraft] = useState<Record<string, St[][]>>({}); const [dirty, setDirty] = useState<string[]>([]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  // Recarga desde el servidor lo que no tiene cambios locales
  useEffect(() => { setDraft((d) => { const n: Record<string, St[][]> = {}; physios.forEach((p) => { n[p.id] = dirty.includes(p.id) && d[p.id] ? d[p.id] : atomsFrom(p.id, av); }); return n; }); }, [physios, av]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = iv;
  // Horas en las que el spa atiende por día de la semana: horario semanal + atenciones especiales próximas (p. ej. un domingo habilitado)
  const allow = useMemo(() => {
    const out: boolean[][] = Array.from({ length: 7 }, () => Array<boolean>(N_ATOMS).fill(!bh.configured));
    if (!bh.configured) return out;
    const fill = (d: number, a: string, b: string) => { for (let i = Math.floor(toMin(a) / ATOM); i < Math.ceil(toMin(b) / ATOM) && i < N_ATOMS; i++) out[d][i] = true; };
    bh.weekly.forEach((w) => fill(w.weekday, w.start, w.end));
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());
    bh.exceptions.filter((x) => x.type === 'special' && x.date >= today).forEach((x) => x.ranges.forEach((r) => fill(dowOf(x.date), r.start, r.end)));
    return out;
  }, [bh]);
  const span = useMemo(() => {
    const mins: number[] = [8 * 60], maxs: number[] = [18 * 60];
    bh.weekly.forEach((w) => { mins.push(toMin(w.start)); maxs.push(toMin(w.end)); });
    Object.values(draft).forEach((wk) => wk.forEach((day) => { const f = day.findIndex((x) => x !== 'n'); const l = day.length - 1 - [...day].reverse().findIndex((x) => x !== 'n'); if (f >= 0) { mins.push(f * ATOM); maxs.push((l + 1) * ATOM); } }));
    return { start: Math.floor(Math.min(...mins) / 60) * 60, end: Math.ceil(Math.max(...maxs) / 60) * 60 };
  }, [draft, bh]);
  const slots = useMemo(() => { const out: { a: number; b: number }[] = []; for (let a = span.start; a < span.end; a += step) out.push({ a, b: Math.min(a + step, span.end) }); return out; }, [span, step]);

  const cellState = (wk: St[][], d: number, a: number, b: number): St | 'x' => { const sl = wk[d].slice(a / ATOM, b / ATOM); return sl.every((v) => v === sl[0]) ? sl[0] : 'x'; };
  const mark = (id: string) => setDirty((l) => (l.includes(id) ? l : [...l, id]));
  const setCells = (id: string, d: number, a: number, b: number, st: St) => { setDraft((dr) => { const wk = dr[id].map((x) => [...x]); for (let i = a / ATOM; i < b / ATOM; i++) wk[d][i] = st; return { ...dr, [id]: wk }; }); mark(id); };
  const click = (id: string, d: number, a: number, b: number) => { const s = cellState(draft[id], d, a, b); setCells(id, d, a, b, s === 'x' ? 'w' : NEXT[s]); };
  const apply = (ids: string[], days: number[], from: string, to: string, st: St) => { ids.forEach((id) => days.forEach((d) => setCells(id, d, Math.floor(toMin(from) / ATOM) * ATOM, Math.min(1440, Math.ceil(toMin(to) / ATOM) * ATOM), st))); };

  async function save() {
    setErr('');
    const empty = dirty.filter((id) => !rowsFrom(draft[id]).length);
    if (empty.length && !window.confirm('Algún fisioterapeuta quedará sin ningún tramo «Disponible» ni «Hora libre». Sin horario configurado la agenda NO le restringe horas. Para bloquearlo por un periodo usa «Permisos». ¿Continuar?')) return;
    setBusy(true);
    try {
      for (const id of dirty) await api(`/availability/week/${id}`, { method: 'PUT', body: { schedules: rowsFrom(draft[id]) } });
      setDirty([]); onSaved();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  const discard = () => { setDraft(Object.fromEntries(physios.map((p) => [p.id, atomsFrom(p.id, av)]))); setDirty([]); setErr(''); };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="av-legend">
        <span><i className="ok" />Disponible</span><span><i className="warn" />Hora libre</span><span><i className="bad" />No disponible</span>
        <small style={{ marginLeft: 'auto' }}>{canEdit ? 'Presiona un recuadro para cambiar su estado y luego guarda los cambios.' : 'Solo lectura.'}</small>
      </div>
      <div className="avg-wrap">
        <div className="avg avg-head"><b>Especialista</b>{WEEK.map((w) => <b key={w.d}>{w.label}</b>)}</div>
        {physios.map((p) => {
          const wk = draft[p.id]; if (!wk) return null;
          const configured = isConfigured(p.id, av) || dirty.includes(p.id);
          return (
            <div className="avg" key={p.id}>
              <div className="avg-who" style={{ gridRow: `1 / span ${slots.length}` }}>
                <Avatar kind="physiotherapists" id={p.id} photoAt={p.photoAt} name={p.fullName} size={64} /><b>{p.fullName}</b><small>{(p.specialties?.[0] ?? 'Fisioterapeuta').toUpperCase()}</small>
                {configured ? <Pill value="ok" label="Con horario" /> : <Pill value="mute" label="Sin horario" />}
                {!configured && <small className="muted" style={{ textTransform: 'none' }}>Sin restricción de horas</small>}
                {dirty.includes(p.id) && <small style={{ color: 'var(--warn)', textTransform: 'none' }}>● Cambios sin guardar</small>}
              </div>
              {slots.map((sl) => WEEK.map((w) => {
                const st = cellState(wk, w.d, sl.a, sl.b); const range = `${toClock(sl.a)}–${toClock(sl.b)}`;
                const cls = st === 'x' ? 'x' : st; const dim = !configured && st === 'n';
                // Como en el sistema 1: «No trabaja» = sin horario ese día (o fuera del horario del spa). Se muestra distinto pero se puede cambiar.
                const outsideSpa = !allow[w.d].slice(sl.a / ATOM, sl.b / ATOM).some(Boolean); const dayEmpty = !wk[w.d].some((v) => v !== 'n');
                const off = st === 'n' && (outsideSpa || dayEmpty);
                return (
                  <button type="button" key={`${sl.a}-${w.d}`} disabled={!canEdit} className={`avg-c ${off ? 'lock' : cls}${dim ? ' dim' : ''}`} title={`${w.label} ${range} · ${off ? 'No trabaja (clic para habilitar)' : st === 'x' ? 'Parcial (clic: Disponible)' : STATE_LABEL[st]}${outsideSpa && st !== 'n' ? ' · el spa no atiende en este horario' : ''}`} onClick={() => click(p.id, w.d, sl.a, sl.b)}
                    style={{ gridRow: slots.indexOf(sl) + 1, gridColumn: WEEK.indexOf(w) + 2 }}>
                    {off ? <><b>—</b><small>No trabaja</small></> : st === 'w' ? <b>{range}</b> : <><b>{st === 'x' ? 'Parcial' : STATE_LABEL[st]}</b><small>{range}</small></>}
                  </button>
                );
              }))}
            </div>
          );
        })}
        {!physios.length && <div className="av-empty">No hay fisioterapeutas para este filtro.</div>}
      </div>
      <Err msg={err} />
      {dirty.length > 0 && (
        <div className="avg-save"><span>Tienes cambios sin guardar ({dirty.length} {dirty.length === 1 ? 'fisioterapeuta' : 'fisioterapeutas'}).</span><button className="btn" onClick={discard} disabled={busy}>Descartar</button><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button></div>
      )}
      {cfg && <ConfigWeekModal physios={physios} onApply={apply} onClose={() => setCfg(false)} />}
    </div>
  );
}

function ExtraModal({ item, physios, defaultPhysio, onClose, onDone }: { item?: Extra; physios: any[]; defaultPhysio?: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ physiotherapistId: item?.physiotherapistId ?? defaultPhysio ?? '', date: item?.date ?? '', startTime: item?.startTime ?? '08:00', endTime: item?.endTime ?? '12:00', reason: item?.reason ?? '', status: item?.status ?? 'authorized' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { if (item) await api(`/availability/extra-hours/${item.id}`, { method: 'PATCH', body: f }); else await api('/availability/extra-hours', { method: 'POST', body: f }); onDone(); onClose(); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={item ? 'Editar horario extra' : 'Nuevo horario extra'} onClose={onClose}>
      <form onSubmit={save}><div className="form">
        {!item && <div className="full"><label className="f req">Fisioterapeuta</label><Select className="input" required value={f.physiotherapistId} onChange={(e) => setF({ ...f, physiotherapistId: e.target.value })}><option value="">— Seleccione —</option>{physios.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</Select></div>}
        <div><label className="f req">Fecha</label><input className="input" type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
        {item && <div><label className="f">Estado</label><Select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="authorized">Autorizado</option><option value="cancelled">Cancelado</option></Select></div>}
        <div><label className="f req">Hora inicial</label><input className="input" type="time" required value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></div>
        <div><label className="f req">Hora final</label><input className="input" type="time" required value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></div>
        <div className="full"><label className="f">Motivo</label><textarea className="input" maxLength={255} placeholder="Ej. Atención adicional fuera del horario habitual" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
      </div><Err msg={err} /><div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : item ? 'Guardar cambios' : 'Autorizar horario'}</button></div></form>
    </Modal>
  );
}

function PermModal({ item, physios, defaultPhysio, onClose, onDone }: { item?: Perm; physios: any[]; defaultPhysio?: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ physiotherapistId: item?.physiotherapistId ?? defaultPhysio ?? '', startsAt: item ? toInput(item.startsAt) : '', endsAt: item ? toInput(item.endsAt) : '', reason: item?.reason ?? '', active: item?.active ?? true });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const body = { ...f, startsAt: fromInput(f.startsAt), endsAt: fromInput(f.endsAt) };
      if (item) await api(`/availability/permissions/${item.id}`, { method: 'PATCH', body }); else await api('/availability/permissions', { method: 'POST', body });
      onDone(); onClose();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={item ? 'Editar permiso' : 'Nuevo permiso'} onClose={onClose}>
      <form onSubmit={save}><p className="muted small" style={{ marginTop: 0 }}>Bloquea nuevas reservas durante una ausencia, descanso, permiso o vacación.</p><div className="form">
        {!item && <div className="full"><label className="f req">Fisioterapeuta</label><Select className="input" required value={f.physiotherapistId} onChange={(e) => setF({ ...f, physiotherapistId: e.target.value })}><option value="">— Seleccione —</option>{physios.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</Select></div>}
        <div><label className="f req">Inicio</label><input className="input" type="datetime-local" required value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></div>
        <div><label className="f req">Finalización</label><input className="input" type="datetime-local" required value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></div>
        {item && <div><label className="f">Estado</label><Select className="input" value={String(f.active)} onChange={(e) => setF({ ...f, active: e.target.value === 'true' })}><option value="true">Activo</option><option value="false">Cancelado</option></Select></div>}
        <div className="full"><label className="f">Motivo</label><textarea className="input" maxLength={255} placeholder="Ej. Vacaciones, ausencia, descanso o capacitación" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
      </div><Err msg={err} /><div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : item ? 'Guardar cambios' : 'Registrar permiso'}</button></div></form>
    </Modal>
  );
}

export function Availability() {
  const { can } = useAuth();
  const [av, setAv] = useState<AvData>(EMPTY_AV); const [bh, setBh] = useState<BH>(EMPTY_BH); const [physios, setPhysios] = useState<any[]>([]);
  const [iv, setIv] = useState(0); const [cfg, setCfg] = useState(false);
  const ivEff = iv || 120;   // por defecto: 2 horas
  const [sub, setSub] = useState<Sub>('regular'); const [filter, setFilter] = useState('');
  const [extra, setExtra] = useState<{ item?: Extra } | null>(null); const [perm, setPerm] = useState<{ item?: Perm } | null>(null);
  const canEdit = can('physiotherapists', 'edit'), canCreate = can('physiotherapists', 'create'), canDelete = can('physiotherapists', 'delete');
  const load = useCallback(() => { api('/availability').then(setAv).catch(() => {}); }, []);
  useEffect(() => { load(); api('/business-hours').then(setBh).catch(() => {}); api('/physiotherapists', { query: { active: true, limit: 500 } }).then((r) => setPhysios(r.data)).catch(() => {}); }, [load]);
  const byId = useMemo(() => new Map(physios.map((p) => [p.id, p])), [physios]);
  const shown = physios.filter((p) => !filter || p.id === filter);
  const extras = av.extraHours.filter((x) => !filter || x.physiotherapistId === filter);
  const perms = av.permissions.filter((x) => !filter || x.physiotherapistId === filter);
  async function del(url: string, msg: string) { if (!window.confirm(msg)) return; try { await api(url, { method: 'DELETE' }); load(); } catch (e: any) { alert(e.message); } }

  return (
    <div className="stack">
      <div className="av-tiles">
        <article><span>Fisioterapeutas</span><b>{physios.length}</b><small>disponibles para agenda</small></article>
        <article><span>Horarios habituales</span><b>{physios.filter((p) => isConfigured(p.id, av)).length}</b><small>fisioterapeutas configurados</small></article>
        <article><span>Horarios extras</span><b>{av.extraHours.filter((x) => x.status === 'authorized').length}</b><small>horarios autorizados</small></article>
        <article><span>Permisos activos</span><b>{av.permissions.filter((x) => x.active).length}</b><small>periodos restringidos</small></article>
      </div>
      <Tabs tabs={[['regular', 'Horarios habituales'], ['extra', 'Horarios extras'], ['permissions', 'Permisos']]} value={sub} onChange={(v) => setSub(v as Sub)} />
      <div className="row between wrap" style={{ alignItems: 'flex-end' }}>
        <div className="row wrap" style={{ alignItems: 'flex-end', gap: 12 }}>
          <div><label className="f">Especialista</label><Select className="input" style={{ width: 'auto', minWidth: 260 }} value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">Todos los especialistas</option>{physios.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</Select></div>
          {sub === 'regular' && <div><label className="f">Intervalo visual</label><Select className="input" style={{ width: 'auto', minWidth: 140 }} value={ivEff} onChange={(e) => setIv(Number(e.target.value))}><option value={30}>30 minutos</option><option value={60}>1 hora</option><option value={120}>2 horas</option></Select></div>}
        </div>
        {sub === 'regular' && canEdit && <button className="btn primary" onClick={() => setCfg(true)}>＋ Configurar semana</button>}
        {sub === 'extra' && canCreate && <button className="btn primary" onClick={() => setExtra({})}>+ Horario extra</button>}
        {sub === 'permissions' && canCreate && <button className="btn primary" onClick={() => setPerm({})}>+ Nuevo permiso</button>}
      </div>

      {sub === 'regular' && <ScheduleGrid physios={shown} av={av} bh={bh} canEdit={canEdit} onSaved={load} iv={ivEff} setIv={setIv} cfg={cfg} setCfg={setCfg} />}

      {sub === 'extra' && (
        <div className="table-wrap"><table className="t"><thead><tr><th>Fisioterapeuta</th><th>Fecha</th><th>Horario</th><th>Motivo</th><th>Estado</th>{canEdit && <th />}</tr></thead><tbody>
          {extras.map((x) => <tr key={x.id}><td>{byId.get(x.physiotherapistId) ? <Person p={byId.get(x.physiotherapistId)} /> : '—'}</td><td><b>{dateLabel(x.date)}</b></td><td className="nowrap">{x.startTime} – {x.endTime}</td><td>{x.reason || 'Sin motivo'}</td><td><Pill value={x.status === 'authorized' ? 'ok' : 'mute'} label={x.status === 'authorized' ? 'Autorizado' : 'Cancelado'} /></td>
            {canEdit && <td className="right nowrap"><button className="btn link" onClick={() => setExtra({ item: x })}>Editar</button>{canDelete && <button className="btn link icon-del" title="Eliminar" aria-label="Eliminar" onClick={() => del(`/availability/extra-hours/${x.id}`, '¿Eliminar este horario extra?')}><Icon name="trash" size={16} /></button>}</td>}</tr>)}
        </tbody></table>{!extras.length && <div className="av-empty">No hay horarios extras registrados.</div>}</div>
      )}

      {sub === 'permissions' && (
        <div className="table-wrap"><table className="t"><thead><tr><th>Fisioterapeuta</th><th>Periodo del permiso</th><th>Motivo</th><th>Estado</th>{canEdit && <th />}</tr></thead><tbody>
          {perms.map((x) => <tr key={x.id}><td>{byId.get(x.physiotherapistId) ? <Person p={byId.get(x.physiotherapistId)} /> : '—'}</td><td><b>{dtLabel(x.startsAt)}</b><div className="small muted">hasta {dtLabel(x.endsAt)}</div></td><td>{x.reason || 'Sin motivo'}</td><td><Pill value={x.active ? 'warn' : 'mute'} label={x.active ? 'Activo' : 'Cancelado'} /></td>
            {canEdit && <td className="right nowrap"><button className="btn link" onClick={() => setPerm({ item: x })}>Editar</button>{canDelete && <button className="btn link icon-del" title="Eliminar" aria-label="Eliminar" onClick={() => del(`/availability/permissions/${x.id}`, '¿Eliminar definitivamente este permiso? El periodo volverá a estar disponible para reservas.')}><Icon name="trash" size={16} /></button>}</td>}</tr>)}
        </tbody></table>{!perms.length && <div className="av-empty">No hay permisos registrados.</div>}</div>
      )}

      {extra && <ExtraModal item={extra.item} physios={physios} defaultPhysio={filter} onClose={() => setExtra(null)} onDone={load} />}
      {perm && <PermModal item={perm.item} physios={physios} defaultPhysio={filter} onClose={() => setPerm(null)} onDone={load} />}
    </div>
  );
}
