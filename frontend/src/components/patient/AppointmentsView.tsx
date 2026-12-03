'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { apptSvc, fmtDate } from '@/lib/format';
import { isLate } from '@/lib/unclosed';
import { Err } from '../ui';
import { Select } from '@/components/Select';
import { AppointmentActions } from '../AppointmentActions';
import { Icon } from '@/components/Icon';

const TZ = 'America/La_Paz';
const hm24 = (d: any) => new Date(d).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
const MES = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sep.', 'oct.', 'nov.', 'dic.'];
/** «05 dic. · 09:00» en la hora de La Paz */
const short = (d: any) => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, day: '2-digit', month: 'numeric' }).formatToParts(new Date(d)); const day = p.find((x) => x.type === 'day')!.value; const mo = Number(p.find((x) => x.type === 'month')!.value); return `${day} ${MES[mo - 1]} · ${hm24(d)}`; };
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

type G = { key: string; id: string; name: string; ptIds: Set<string> };
type Row = { key: string; hist?: { from: string; to: string; cause?: string; physio?: string; toPhysio?: string }; a: any; ses?: any; at: string };
const FILTERS: [string, string][] = [['all', 'Todos los estados'], ['scheduled', 'Programada'], ['confirmed', 'Confirmada'], ['late', 'Por cerrar'], ['attended', 'Asistió'], ['no_show', 'No asistió'], ['cancelled', 'Cancelada'], ['resched', 'Reprogramada']];
const LBL: Record<string, string> = { scheduled: 'Programada', confirmed: 'Confirmada', late: 'Por cerrar', attended: 'Asistió', no_show: 'No asistió', cancelled: 'Cancelada', resched: 'Reprogramada' };

export function AppointmentsView({ patientId, refreshKey, onChange }: { patientId: string; refreshKey: unknown; onChange: () => void }) {
  const { can } = useAuth();
  const [appts, setAppts] = useState<any[]>([]); const [ses, setSes] = useState<any[]>([]); const [pts, setPts] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [err, setErr] = useState('');
  const [sel, setSel] = useState('all'); const [fst, setFst] = useState('all');
  const load = () => {
    Promise.all([api('/appointments', { query: { patientId, limit: 500 } }), can('sessions', 'view') ? api('/sessions', { query: { patientId, limit: 500 } }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }), can('patient-treatments', 'view') ? api('/patient-treatments', { query: { patientId, limit: 500 } }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] })])
      .then(([a, c, b]) => { setAppts(a.data); setSes(c.data); setPts(b.data); setErr(''); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [patientId, refreshKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Compras (misma numeración de ID que Tratamientos y Sesiones: incluye las anuladas, aquí solo se muestran las vigentes o realizadas)
  const { groups, cancelledPt } = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const r of pts) { const k = r.saleNoteId ?? `pt:${r.id}`; m.set(k, [...(m.get(k) ?? []), r]); }
    const list = [...m.entries()].map(([key, rows]) => {
      rows.sort((a, b) => String(a.treatment?.name).localeCompare(String(b.treatment?.name), 'es'));
      const f = rows[0]; const pk = f.package;
      return { key, rows, name: pk ? (pk.custom ? String(pk.name).split(' · ')[0] : pk.name) : f.treatment?.name ?? 'Tratamiento', start: rows.map((r) => r.startDate).sort()[0] as string };
    }).sort((a, b) => a.start.localeCompare(b.start) || a.key.localeCompare(b.key));
    const numbered = list.map((g, i) => ({ ...g, id: String(i + 1).padStart(3, '0') }));
    const cancelled = new Set<string>(pts.filter((r) => r.status === 'cancelled').map((r) => r.id));
    const gs: G[] = numbered.map((g) => ({ ...g, rows: g.rows.filter((r) => r.status !== 'cancelled') })).filter((g) => g.rows.length).map((g) => ({ key: g.key, id: g.id, name: g.name, ptIds: new Set<string>(g.rows.map((r) => r.id)) })).reverse();   // más reciente primero
    return { groups: gs, cancelledPt: cancelled };
  }, [pts]);

  // compras de la cita: las que trae al agendarse o, si se agendó sin enlazar, las de la sesión que se registró desde ella
  const ptOf = (a: any): string[] => {
    const ids = [...new Set<string>([a.patientTreatmentId, ...(a.services ?? []).map((v: any) => v.ptId)].filter(Boolean))];
    return ids.length ? ids : ses.filter((x) => x.appointmentId === a.id && x.patientTreatmentId).map((x) => x.patientTreatmentId);
  };
  /** compra a la que pertenece la cita: 'none' = sin compra asignada; null = pertenece solo a una compra anulada (no cuenta) */
  const groupOf = (a: any): string | null => {
    const ids = ptOf(a); if (!ids.length) return 'none';
    const g = groups.find((x) => ids.some((i) => x.ptIds.has(i)));
    if (g) return g.key;
    return ids.every((i) => cancelledPt.has(i)) ? null : 'none';
  };
  // «Sesión 2 de 5»: la de la sesión registrada; en las citas pendientes, la que sigue en el paquete según el orden de las fechas
  const ptById = useMemo(() => new Map<string, any>(pts.map((r) => [r.id, r])), [pts]);
  const single = (a: any): string | null => { if ((a.services?.length ?? 0) > 1) return null; const ids = ptOf(a); return ids.length === 1 ? ids[0] : null; };
  const numOf = (a: any): { n: number; total: number } | null => {
    const pid = single(a); const pt = pid ? ptById.get(pid) : null; if (!pid || !pt) return null;
    const total = Math.max(pt.totalSessions ?? 0, 0);
    if (a.status === 'attended') { const x = ses.find((q) => q.appointmentId === a.id); return x?.sessionNumber ? { n: x.sessionNumber, total } : null; }
    if (!['scheduled', 'confirmed'].includes(a.status)) return null;
    const open = appts.filter((q) => ['scheduled', 'confirmed'].includes(q.status) && single(q) === pid).sort((x, y) => +new Date(x.startsAt) - +new Date(y.startsAt));
    const done = ses.filter((q) => q.patientTreatmentId === pid).length;
    return { n: done + open.findIndex((q) => q.id === a.id) + 1, total };
  };
  const withG = useMemo(() => appts.map((a) => ({ a, g: groupOf(a) })).filter((x) => x.g !== null) as { a: any; g: string }[], [appts, groups, ses]);   // eslint-disable-line react-hooks/exhaustive-deps
  const inSel = withG.filter((x) => sel === 'all' || x.g === sel).map((x) => x.a);

  // Sesiones registradas directamente (sin cita agendada): también cuentan como atendidas, aparecen como «Asistió»
  const sesIn = useMemo(() => {
    const apIds = new Set(appts.map((a) => a.id));
    return ses.filter((x) => !(x.appointmentId && apIds.has(x.appointmentId))).map((x) => {
      const g = x.patientTreatmentId ? (groups.find((q) => q.ptIds.has(x.patientTreatmentId))?.key ?? (cancelledPt.has(x.patientTreatmentId) ? null : 'none')) : 'none';
      return { x, g };
    }).filter((y) => y.g !== null && (sel === 'all' || y.g === sel)).map((y) => y.x);
  }, [ses, appts, groups, cancelledPt, sel]);
  const state = (a: any) => (isLate(a) ? 'late' : a.status);
  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    for (const a of inSel) {
      out.push({ key: a.id, a, at: a.startsAt });
      (a.rescheduleHistory ?? []).forEach((h: any, i: number) => out.push({ key: `${a.id}:h${i}`, a, hist: h, at: h.from }));
    }
    for (const x of sesIn) out.push({ key: 's:' + x.id, a: null, ses: x, at: x.sessionAt });
    return out.sort((x, y) => +new Date(y.at) - +new Date(x.at));
  }, [inSel, sesIn]);   // eslint-disable-line react-hooks/exhaustive-deps
  const shown = rows.filter((r) => fst === 'all' || (r.ses ? fst === 'attended' : r.hist ? fst === 'resched' : state(r.a) === fst));

  const nNo = inSel.filter((a) => a.status === 'no_show').length;
  const nRe = inSel.reduce((s, a) => s + (a.rescheduleCount || 0), 0);
  const nLate = inSel.filter(isLate).length;

  const reload = () => { load(); onChange(); };

  if (loading) return <div className="empty">Cargando citas…</div>;
  return (
    <div className="ap">
      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Citas del paciente</h2>
        {can('appointments', 'create') ? <button className="btn primary" onClick={() => window.dispatchEvent(new CustomEvent('patient-new-appt'))}>+ Agendar cita</button> : null}
      </div>
      {err && <Err msg={err} />}
      <div className="ap-flt">
        {groups.length > 0 && <label className="ap-f">
          <Select className="input" aria-label="Paquete" value={sel} onChange={(e) => setSel(e.target.value)}>
            <option value="all">Tus paquetes</option>
            {groups.map((g) => <option key={g.key} value={g.key}>ID {g.id} · {g.name}</option>)}
          </Select></label>}
        <label className="ap-f"><Select className="input" value={fst} onChange={(e) => setFst(e.target.value)} aria-label="Estado">{FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></label>
      </div>
      <div className="ap-sum">
        <div><b>{inSel.length + sesIn.length}</b><span>{plural(inSel.length + sesIn.length, 'cita', 'citas')}</span></div>
        <div><b>{nNo}</b><span>{plural(nNo, 'inasistencia', 'inasistencias')}</span></div>
        <div><b>{nRe}</b><span>{plural(nRe, 'reprogramación', 'reprogramaciones')}</span></div>
        {nLate > 0 && <div className="late"><b>{nLate}</b><span>por cerrar</span></div>}
      </div>
      {shown.length === 0 ? <div className="empty">{inSel.length + sesIn.length ? 'Ninguna cita con ese estado' : 'Sin citas'}</div> : (
        <div className="ap-tbl" role="table">
          <div className="ap-r ap-h" role="row"><span>Fecha y hora</span><span>Tratamiento</span><span>Fisioterapeuta</span><span>Estado</span><span className="ap-ac">Acciones</span></div>
          {shown.map((r) => {
            if (r.ses) { const x = r.ses; return (
              <div key={r.key} className="ap-r" role="row">
                <span className="ap-d" data-l="Fecha y hora"><b>{fmtDate(x.sessionAt)}</b><small>{hm24(x.sessionAt)}</small></span>
                <span className="ap-tr" data-l="Tratamiento">{x.treatment?.name ?? 'Sesión'}{sel !== 'all' && x.sessionNumber && ptById.get(x.patientTreatmentId)?.totalSessions ? <small>Sesión {x.sessionNumber} de {ptById.get(x.patientTreatmentId).totalSessions}</small> : null}</span>
                <span data-l="Fisioterapeuta">{x.physiotherapist?.fullName ?? '—'}</span>
                <span className="ap-s" data-l="Estado"><i className="ap-st attended">Asistió</i><small>Sesión registrada sin cita previa</small></span>
                <span className="ap-ac" data-l="Acciones"><span className="ap-closed"><Icon name="lock" size={14} /> Cerrada</span></span>
              </div>); }
            const a = r.a; const h = r.hist; const st = h ? 'resched' : state(a); const when = h ? h.from : a.startsAt; const end = h ? new Date(+new Date(h.from) + (+new Date(a.endsAt) - +new Date(a.startsAt))).toISOString() : a.endsAt;
            const sub = h ? <>Nueva fecha: {short(h.to)}{h.toPhysio && h.physio && h.toPhysio !== h.physio ? ` · con ${h.toPhysio}` : ''}{h.cause === 'absence' ? ' · por ausencia del profesional' : ''}</>
              : st === 'late' ? 'Falta cerrar: marcar si asistió o no'
              : st === 'scheduled' ? 'Pendiente de confirmar'
              : st === 'cancelled' && a.cancelReason ? a.cancelReason
              : a.rescheduleCount > 0 && ['scheduled', 'confirmed'].includes(a.status) ? `Reprogramada ${a.rescheduleCount} ${a.rescheduleCount === 1 ? 'vez' : 'veces'}` : '';
            return (
              <div key={r.key} className={'ap-r' + (h ? ' hist' : '')} data-aid={h ? undefined : a.id} role="row">
                <span className="ap-d" data-l="Fecha y hora"><b>{fmtDate(when)}</b><small>{hm24(when)} – {hm24(end)}</small></span>
                <span className="ap-tr" data-l="Tratamiento">{apptSvc(a, 'Cita general')}{(() => { const q = h || sel === 'all' ? null : numOf(a); return q && q.total ? <small className={q.n > q.total ? 'over' : ''}>Sesión {q.n} de {q.total}{q.n > q.total ? ' · fuera del paquete' : ''}</small> : null; })()}</span>
                <span data-l="Fisioterapeuta">{h ? h.physio ?? '—' : a.physiotherapist?.fullName ?? '—'}</span>
                <span className="ap-s" data-l="Estado"><i className={'ap-st ' + st}>{LBL[st]}</i>{sub && <small>{sub}</small>}</span>
                <span className="ap-ac" data-l="Acciones">{h ? <span className="ap-none">—</span> : ['attended', 'no_show', 'cancelled'].includes(a.status) ? <span className="ap-closed"><Icon name="lock" size={14} /> Cerrada</span> : <AppointmentActions row={a} reload={reload} menu />}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
