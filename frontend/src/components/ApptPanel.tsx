'use client';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ServicePicker, type ServiceValue } from '@/components/ServicePicker';
import { Select } from '@/components/Select';
import { Err } from '@/components/ui';
import { EMPTY_AV, EMPTY_BH, bizDay, canWork, toClock, type AvData, type BH } from '@/lib/availability';

export type ApptInit = { patientId?: string; physiotherapistId?: string; date?: string; time?: string };
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const minsOf = (v: string) => { const d = new Date(v); return d.getHours() * 60 + d.getMinutes(); };
const toM = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const longDay = (s: string) => cap(parse(s).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' }));
const shortDay = (s: string) => cap(parse(s).toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric', month: 'short' }));
const list = (path: string, query: any = {}) => api(path, { query: { limit: 1000, ...query } }).then((r: any) => (r.data ?? r) as any[]).catch(() => [] as any[]);
const FREQ: [string, string, number[]][] = [['w', 'Una vez por semana', [7]], ['w2', 'Dos veces por semana', [3, 4]], ['o', 'Día por medio', [2]], ['d', 'Todos los días', [1]]];

/**
 * Panel lateral para reservar una cita: viene con día, hora y fisioterapeuta ya llenos cuando se abre desde el calendario,
 * muestra solo horarios libres y avisa de choques antes de guardar. Puede agendar todas las sesiones de un paquete.
 */
export function ApptPanel({ init, lockPatient, onClose, onSaved }: { init?: ApptInit; lockPatient?: boolean; onClose: () => void; onSaved: (first: any, sendWa: boolean) => void }) {
  const { can } = useAuth();
  const today = iso(new Date());
  const [patient, setPatient] = useState<any>(null); const [q, setQ] = useState(''); const [found, setFound] = useState<any[]>([]); const [newP, setNewP] = useState<null | { firstName: string; lastName: string; phone: string }>(null);
  const [svc, setSvc] = useState<ServiceValue | ''>('');
  const [physios, setPhysios] = useState<any[]>([]); const [phId, setPhId] = useState(init?.physiotherapistId ?? '');
  const [date, setDate] = useState(init?.date && init.date >= today ? init.date : today); const [time, setTime] = useState(init?.time ?? '');
  const [notes, setNotes] = useState(''); const [wa, setWa] = useState(true);
  const [trs, setTrs] = useState<any[]>([]); const [pks, setPks] = useState<any[]>([]);
  const [av, setAv] = useState<AvData>(EMPTY_AV); const [bh, setBh] = useState<BH>(EMPTY_BH);
  const [rows, setRows] = useState<any[]>([]);
  const [pkgOn, setPkgOn] = useState(false); const [freq, setFreq] = useState('w');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');

  useEffect(() => {
    list('/physiotherapists', { active: true }).then(setPhysios); list('/treatments').then(setTrs); list('/packages').then(setPks);
    api('/availability').then(setAv).catch(() => {}); api('/business-hours').then(setBh).catch(() => {});
    if (init?.patientId) api(`/patients/${init.patientId}`).then(setPatient).catch(() => {});
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Búsqueda de pacientes
  useEffect(() => {
    if (patient || !q.trim()) { setFound([]); return; }
    const t = setTimeout(() => list('/patients', { search: q.trim(), limit: 6 }).then(setFound), 220); return () => clearTimeout(t);
  }, [q, patient]);

  // Citas existentes: de la fecha elegida (y, si se agenda un paquete, de los próximos 4 meses)
  useEffect(() => {
    const from = parse(date), to = parse(addDays(date, pkgOn ? 130 : 1));
    list('/appointments', { from: from.toISOString(), to: to.toISOString(), limit: 2000 }).then(setRows);
  }, [date, pkgOn]);

  const tid = svc ? svc.treatmentId : '';
  const treatment = trs.find((t) => t.id === tid);
  const dur: number = treatment?.durationMinutes ?? 60;
  const pkg = svc && svc.key.startsWith('p:') ? pks.find((p) => p.id === svc.key.slice(2)) : undefined;
  const pkgSessions: number = pkg && tid ? (pkg.items?.find((i: any) => i.treatmentId === tid)?.sessions ?? 1) : 1;
  useEffect(() => { if (pkgSessions <= 1) setPkgOn(false); }, [pkgSessions]);

  const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
  const busyAt = (id: string, d: string, m: number, len: number) => rows.some((r) => r.physiotherapistId === id && !['cancelled', 'no_show'].includes(r.status) && iso(new Date(r.startsAt)) === d && minsOf(r.startsAt) < m + len && minsOf(r.endsAt) > m);
  const freeFor = (id: string, d: string, m: number) => !(d < today || (d === today && m <= nowMin)) && canWork(id, d, m, m + dur, av, bh) && !busyAt(id, d, m, dur);
  /** Fisioterapeuta libre en ese horario: el elegido o, con «cualquiera», el primero disponible. */
  const who = (d: string, m: number) => phId ? (freeFor(phId, d, m) ? phId : null) : (physios.find((p) => freeFor(p.id, d, m))?.id ?? null);

  const biz = bizDay(date, bh);
  const [S, E] = !biz.unrestricted && biz.ranges.length ? [Math.min(...biz.ranges.map((r) => r.s)), Math.max(...biz.ranges.map((r) => r.e))] : [7 * 60, 21 * 60];
  const step = bh.intervalMinutes || 30;
  const times = useMemo(() => { const out: { m: number; ok: boolean }[] = []; for (let m = Math.ceil(S / step) * step; m + dur <= E; m += step) out.push({ m, ok: !!who(date, m) }); return out; }, [S, E, step, dur, date, phId, rows, physios, av, bh]); // eslint-disable-line react-hooks/exhaustive-deps
  const m0 = time ? toM(time) : null;
  const okNow = m0 !== null && !!who(date, m0);

  // Plan de sesiones del paquete: cada sesión al mismo horario; si ese día no se puede, se corre al siguiente día libre
  const plan = useMemo(() => {
    if (!pkgOn || m0 === null || pkgSessions <= 1) return [];
    const steps = FREQ.find((f) => f[0] === freq)![2]; const out: { date: string; phId: string | null; moved: boolean }[] = [];
    let target = date;
    for (let i = 0; i < pkgSessions; i++) {
      if (i > 0) target = addDays(target, steps[(i - 1) % steps.length]);
      let d = target, id = who(d, m0), tries = 0;
      while (!id && tries < 14) { d = addDays(d, 1); id = who(d, m0); tries++; }
      out.push({ date: d, phId: id, moved: d !== target }); if (id) target = d;   // el siguiente parte desde la fecha real
    }
    return out;
  }, [pkgOn, m0, pkgSessions, freq, date, phId, rows, physios, av, bh, dur]); // eslint-disable-line react-hooks/exhaustive-deps
  const planBad = pkgOn && plan.some((p) => !p.phId);

  const sameDay = patient ? rows.filter((r) => r.patientId === patient.id && iso(new Date(r.startsAt)) === date && !['cancelled', 'no_show'].includes(r.status)) : [];
  const phName = (id: string | null) => physios.find((p) => p.id === id)?.fullName ?? '';

  async function createPatient() {
    if (!newP) return; setErr('');
    try { const p = await api('/patients', { method: 'POST', body: { firstName: newP.firstName.trim(), lastName: newP.lastName.trim(), phone: newP.phone.trim() || undefined } }); setPatient(p); setNewP(null); setQ(''); }
    catch (e: any) { setErr(e.message); }
  }

  async function save() {
    setErr('');
    if (!patient) return setErr('Elija el paciente');
    if (!svc || !tid) return setErr(svc ? 'Elija el servicio de la cita' : 'Elija el servicio');
    if (m0 === null) return setErr('Elija la hora');
    const items = pkgOn ? plan : [{ date, phId: who(date, m0), moved: false }];
    if (items.some((i) => !i.phId)) return setErr('Ese horario ya no está disponible. Elija otro.');
    setBusy(true); let first: any = null; let done = 0;
    try {
      for (let i = 0; i < items.length; i++) {
        const d = parse(items[i].date); d.setHours(0, m0, 0, 0);
        const tag = pkgOn ? `${svc.note ?? ''} (sesión ${i + 1}/${items.length})` : (svc.note ?? '');
        const r = await api('/appointments', { method: 'POST', body: { patientId: patient.id, physiotherapistId: items[i].phId, treatmentId: tid, startsAt: d.toISOString(), notes: [tag, notes.trim()].filter(Boolean).join(' · ') || undefined } });
        first ??= r; done++;
      }
      onSaved(first, wa && !!patient.phone);
    } catch (e: any) {
      setErr(done ? `Se agendaron ${done} de ${items.length} sesiones. Falló la siguiente: ${e.message}` : e.message);
      if (done) onSaved(null, false);
    } finally { setBusy(false); }
  }

  const when = date ? `${longDay(date)}${time ? ` · ${time} – ${toClock(toM(time) + dur)}` : ''}` : '';
  return createPortal(
    <div className="np-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="np" role="dialog" aria-label="Nueva cita">
        <header className="np-h"><div><h2>Nueva cita</h2><small>{when || 'Elija día y hora'}{phId ? ` · ${phName(phId)}` : ''}</small></div><button className="icon-btn" onClick={onClose} aria-label="Cerrar">✕</button></header>
        <div className="np-body">
          <label className="f req">Paciente</label>
          {patient ? (
            <div className="np-pt"><div><b>{patient.firstName} {patient.lastName}</b><small>{patient.code}{patient.phone ? ` · ${patient.phone}` : ' · sin teléfono'}</small></div>{!lockPatient && <button className="btn sm" onClick={() => { setPatient(null); setQ(''); }}>Cambiar</button>}</div>
          ) : newP ? (
            <div className="np-new stack">
              <div className="np-two"><input className="input" placeholder="Nombres" value={newP.firstName} onChange={(e) => setNewP({ ...newP, firstName: e.target.value })} /><input className="input" placeholder="Apellidos" value={newP.lastName} onChange={(e) => setNewP({ ...newP, lastName: e.target.value })} /></div>
              <input className="input" placeholder="Teléfono (ej. 75555555)" value={newP.phone} onChange={(e) => setNewP({ ...newP, phone: e.target.value })} />
              <div className="row"><button className="btn sm" onClick={() => setNewP(null)}>Cancelar</button><button className="btn sm primary" disabled={!newP.firstName.trim() || !newP.lastName.trim()} onClick={createPatient}>Registrar paciente</button></div>
            </div>
          ) : (
            <div className="np-search">
              <input className="input" autoFocus={!init?.patientId} placeholder="Buscar por nombre, carnet, código o teléfono…" value={q} onChange={(e) => setQ(e.target.value)} />
              {q.trim() && (
                <div className="np-res">
                  {found.map((p) => <button key={p.id} type="button" onClick={() => setPatient(p)}><b>{p.firstName} {p.lastName}</b><small>{p.code}{p.phone ? ` · ${p.phone}` : ''}</small></button>)}
                  {!found.length && <div className="np-none">Sin resultados</div>}
                  {can('patients', 'create') && <button type="button" className="np-add" onClick={() => { const [a, ...b] = q.trim().split(/\s+/); setNewP({ firstName: a ?? '', lastName: b.join(' '), phone: '' }); }}>+ Registrar nuevo paciente «{q.trim()}»</button>}
                </div>
              )}
            </div>
          )}

          <label className="f req">Servicio</label>
          <ServicePicker value={svc} onChange={(v) => { setSvc(v); setTime((t) => t); }} />
          {treatment && <small className="muted">Duración: {dur} min{pkg ? ` · ${pkgSessions} sesión${pkgSessions === 1 ? '' : 'es'} de este tratamiento en el paquete` : ''}</small>}

          <label className="f">Fisioterapeuta</label>
          <Select className="input" value={phId} onChange={(e) => setPhId(e.target.value)}><option value="">Cualquiera libre</option>{physios.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</Select>

          <label className="f req">Fecha</label>
          <input className="input" type="date" min={today} value={date} onChange={(e) => { setDate(e.target.value || today); setTime(''); }} />
          {biz.closedBy && <div className="np-msg bad">El spa no atiende ese día: {biz.closedBy}. Elija otra fecha.</div>}

          {!biz.closedBy && <>
            <label className="f req">Horarios libres ese día</label>
            <div className="np-times">
              {times.map((t) => <button key={t.m} type="button" disabled={!t.ok} className={'np-t' + (time === toClock(t.m) ? ' on' : '') + (t.ok ? '' : ' no')} onClick={() => setTime(toClock(t.m))}>{toClock(t.m)}</button>)}
              {!times.length && <span className="muted">No hay horarios para ese día.</span>}
              {times.length > 0 && !times.some((t) => t.ok) && <span className="np-msg bad" style={{ width: '100%' }}>No quedan horarios libres ese día{phId ? ' con este profesional' : ''}. Pruebe otra fecha.</span>}
            </div>
            {m0 !== null && (okNow
              ? <div className="np-msg ok">✓ Horario disponible{!phId && who(date, m0) ? ` con ${phName(who(date, m0))}` : ''}.</div>
              : <div className="np-msg bad">Ese horario ya no está libre. Elija otro.</div>)}
            {sameDay.length > 0 && <div className="np-msg warn">Este paciente ya tiene {sameDay.length === 1 ? 'otra cita' : `${sameDay.length} citas`} ese día ({sameDay.map((r) => new Date(r.startsAt).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })).join(', ')}).</div>}
          </>}

          {pkgSessions > 1 && (
            <div className="np-tg"><label className="np-sw"><input type="checkbox" checked={pkgOn} onChange={(e) => setPkgOn(e.target.checked)} /><i /></label>
              <div><b>Agendar las {pkgSessions} sesiones del paquete</b><small>Se reservan al mismo horario; si un día no se puede, se corre al siguiente libre.</small></div></div>
          )}
          {pkgOn && (
            <div className="np-plan">
              <Select className="input" value={freq} onChange={(e) => setFreq(e.target.value)}>{FREQ.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
              {m0 === null ? <small className="muted">Elija la hora para ver las fechas.</small> : <ol>{plan.map((p, i) => <li key={i} className={p.phId ? '' : 'bad'}><b>{i + 1}.</b> {shortDay(p.date)} · {time}{p.phId ? ` · ${phName(p.phId)}` : ' · sin horario libre'}{p.moved && p.phId ? <em> (movida)</em> : null}</li>)}</ol>}
            </div>
          )}

          <div className="np-tg"><label className="np-sw"><input type="checkbox" checked={wa} onChange={(e) => setWa(e.target.checked)} /><i /></label><div><b>Enviar confirmación por WhatsApp</b><small>{patient && !patient.phone ? 'El paciente no tiene teléfono registrado.' : 'Al guardar se abre el mensaje listo para enviar.'}</small></div></div>

          <label className="f">Notas</label>
          <textarea className="input" rows={2} placeholder="Opcional…" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <Err msg={err} />
        </div>
        <footer className="np-f"><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy || !patient || !tid || m0 === null || (pkgOn ? planBad : !okNow)} onClick={save}>{busy ? 'Guardando…' : pkgOn ? `Guardar ${pkgSessions} citas` : 'Guardar cita'}</button></footer>
      </aside>
    </div>, document.body);
}
