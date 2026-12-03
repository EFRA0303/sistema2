'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, isPartial } from '@/lib/format';
import { Err } from '../ui';
import { Select } from '@/components/Select';
import { EditSessionModal, SessionModal } from '@/components/SessionForm';
import { Icon } from '@/components/Icon';
import { ChargeModal } from './ChargeModal';
import { ReceiptDetail } from './ReceiptDetail';

const hm24 = (d: any) => new Date(d).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/La_Paz' });
const lines = (t: string) => String(t ?? '').split(/\n+/).map((x) => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
const bullets = (t: string) => { const l = lines(t); return l.length === 1 ? <div>{l[0]}</div> : <ul className="sv-ul">{l.map((x, i) => <li key={i}>{x}</li>)}</ul>; };
/** «Aceite de maderoterapia», «1 par de guantes»: lo que se usó, en una línea */
const prodLine = (p: any) => { const n = p.product?.name ?? 'Producto'; if (isPartial(p.product)) return n; const q = Number(p.quantity) || 1; const u = p.product?.unit; return u && u !== 'unidad' ? `${q} ${u} de ${n.charAt(0).toLowerCase()}${n.slice(1)}` : q > 1 ? `${q} × ${n}` : n; };
type G = { key: string; id: string; name: string; code: string | null; kind: string; rows: any[]; start: string };
const KIND: Record<string, string> = { custom: 'Paquete personalizado', spa: 'Paquete del spa', single: 'Tratamiento suelto' };

export function SessionsView({ patientId, refreshKey, focus, onChange }: { patientId: string; refreshKey: number; focus: { id: string; label: string } | null; onChange: () => void }) {
  const { can } = useAuth();
  const [pts, setPts] = useState<any[]>([]); const [ses, setSes] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [err, setErr] = useState('');
  const [ev, setEv] = useState<any[]>([]); const [sel, setSel] = useState<string>(''); const [openT, setOpenT] = useState<Record<string, boolean>>({}); const [openS, setOpenS] = useState<Record<string, boolean>>({});
  const [appts, setAppts] = useState<any[]>([]); const [reg, setReg] = useState<any>(null); const [openG, setOpenG] = useState<Record<string, boolean>>({}); const [edit, setEdit] = useState<any>(); const [init, setInit] = useState(false); const [chg, setChg] = useState<string>(); const [rcp, setRcp] = useState<string>();
  const load = () => {
    Promise.all([api('/patient-treatments', { query: { patientId, limit: 500 } }), api('/sessions', { query: { patientId, limit: 500 } }), can('appointments', 'view') ? api('/appointments', { query: { patientId, limit: 500 } }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] })])
      .then(([a, b, c]) => { setPts(a.data); setSes(b.data); setAppts(c.data); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [patientId, refreshKey]);
  useEffect(() => { if (can('measurements', 'view')) api('/measurements/evolution', { query: { patientId } }).then((r: any) => setEv(r.data ?? [])).catch(() => setEv([])); }, [patientId, refreshKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  const mLine = (m: any) => [['weight', 'Peso', 'kg'], ['waist', 'Cintura', 'cm'], ['abdomen', 'Abdomen', 'cm'], ['hip', 'Cadera', 'cm'], ['arms', 'Brazos', 'cm'], ['legs', 'Piernas', 'cm']].filter(([k]) => m[k] != null).map(([k, l, u]) => `${l} ${m[k]} ${u}`).join(' · ') || 'Sin valores';
  /** Medidas de la sesión: el control tomado ese día y, en la sesión 1, las medidas iniciales con la fecha original de su valoración */
  const measBlock = (x: any) => {
    const ctl = ev.find((m) => m.sessionId === x.id);
    const nid = pts.find((y) => y.id === x.patientTreatmentId)?.saleNoteId;
    const ini = x.sessionNumber === 1 && nid ? ev.find((m) => m.role === 'initial' && !m.annulled && m.saleNoteIds.includes(nid)) : null;
    if (!ctl && !ini) return null;
    return <div><small>Medidas</small>
      {ini && <div className="sv-kv"><b>Medidas iniciales</b><span>{mLine(ini)} · valoración {ini.assessmentCode} del {fmtDate(ini.measuredOn)}</span></div>}
      {ctl && <div className="sv-kv"><b>{ctl.role === 'final' ? 'Control final' : 'Control'}</b><span>{mLine(ctl)}{Object.keys(ctl.photos ?? {}).length ? ` · ${Object.keys(ctl.photos).length} foto(s)` : ''}{ctl.notes ? ` · ${ctl.notes}` : ''}</span></div>}
    </div>;
  };

  const groups: G[] = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const r of pts) { const k = r.saleNoteId ?? `pt:${r.id}`; m.set(k, [...(m.get(k) ?? []), r]); }
    const list = [...m.entries()].map(([key, rows]) => {
      rows.sort((a, b) => String(a.treatment?.name).localeCompare(String(b.treatment?.name), 'es'));
      const f = rows[0]; const pk = f.package;
      return { key, id: '', name: pk ? (pk.custom ? String(pk.name).split(' · ')[0] : pk.name) : f.treatment?.name ?? 'Tratamiento', code: pk?.code ?? f.treatment?.code ?? null, kind: pk ? (pk.custom ? 'custom' : 'spa') : 'single', rows, start: rows.map((r) => r.startDate).sort()[0] };
    }).sort((a, b) => a.start.localeCompare(b.start) || a.key.localeCompare(b.key));
    // el ID sigue la misma numeración que Tratamientos (incluye las anuladas); aquí solo se muestran las vigentes o realizadas
    return list.map((g, i) => ({ ...g, id: String(i + 1).padStart(3, '0') })).map((g) => ({ ...g, rows: g.rows.filter((r) => r.status !== 'cancelled') })).filter((g) => g.rows.length).reverse();   // más reciente primero
  }, [pts]);

  const sesBy = useMemo(() => { const m: Record<string, any[]> = {}; for (const x of ses) if (x.patientTreatmentId) (m[x.patientTreatmentId] ??= []).push(x); for (const k in m) m[k].sort((a, b) => +new Date(a.sessionAt) - +new Date(b.sessionAt)); return m; }, [ses]);
  const apptBy = useMemo(() => { const m: Record<string, any[]> = {}; for (const x of appts) if (['scheduled', 'confirmed'].includes(x.status)) for (const id of new Set<string>([x.patientTreatmentId, ...(x.services ?? []).map((v: any) => v.ptId)].filter(Boolean))) (m[id] ??= []).push(x); for (const k in m) m[k].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt)); return m; }, [appts]);
  const orphans = useMemo(() => ses.filter((x) => !x.patientTreatmentId || !pts.some((p) => p.id === x.patientTreatmentId)), [ses, pts]);

  // al entrar a Sesiones se ven todas; solo «Ver registro» desde Tratamientos preselecciona la compra
  useEffect(() => { if (!loading && !init) { setInit(true); setSel('all'); } }, [loading, init]);

  // «Ver registro» desde Tratamientos: abre la compra, el tratamiento y la sesión, y la resalta
  useEffect(() => {
    if (!focus || loading) return;
    const s = ses.find((x) => x.id === focus.id); if (!s) return;
    const g = groups.find((x) => x.rows.some((r) => r.id === s.patientTreatmentId));
    setSel(g ? g.key : 'all'); setInit(true); setOpenT((o) => ({ ...o, [s.patientTreatmentId ?? 'o:' + s.treatmentId]: true })); setOpenS((o) => ({ ...o, [s.id]: true }));
    let tries = 0; const t = setInterval(() => { const el = document.querySelector(`[data-sid="${s.id}"]`) as HTMLElement | null; if (el) { clearInterval(t); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('row-focus'); setTimeout(() => el.classList.remove('row-focus'), 6000); } else if (++tries > 20) clearInterval(t); }, 200);
    return () => clearInterval(t);
  }, [focus, loading, ses, groups]);

  const shown = sel === 'all' || !sel ? groups : groups.filter((g) => g.key === sel);
  const cur = sel && sel !== 'all' ? groups.find((g) => g.key === sel) : null;
  const rowsShown = shown.flatMap((g) => g.rows);
  const done = rowsShown.reduce((a, r) => a + (sesBy[r.id]?.length ?? 0), 0); const total = rowsShown.reduce((a, r) => a + Math.max(r.totalSessions, sesBy[r.id]?.length ?? 0), 0);

  async function annul(s: any) { if (confirm('¿Anular esta sesión? Se devuelve al paquete y se repone el inventario.')) { try { await api(`/sessions/${s.id}`, { method: 'DELETE' }); load(); onChange(); } catch (e: any) { setErr(e.message); } } }

  const sessionRows = (list: any[], totalN: number, ap: any[] = [], tid?: string) => (
    <div className="sv-tbl">
      <div className="sv-r sv-h"><span>Sesión</span><span>Fecha y hora</span><span>Estado</span><span>Fisioterapeuta</span><span className="sv-ac">Acción</span></div>
      {list.map((x, i) => { const o = !!openS[x.id]; return (
        <div key={x.id} data-sid={x.id} className={'sv-sess' + (o ? ' on' : '')}>
          <div className="sv-r"><b>Sesión {i + 1} de {Math.max(totalN, list.length)}</b><span>{fmtDate(x.sessionAt)} · {hm24(x.sessionAt)}</span><span><span className="sv-st">Realizada</span></span><span>{x.physiotherapist?.fullName ?? '—'}</span>
            <span className="sv-ac"><button type="button" className={'btn sm sv-det' + (o ? ' on' : '')} aria-expanded={o} onClick={() => setOpenS({ ...openS, [x.id]: !o })}>Ver detalle <Icon name="arrow" size={14} /></button></span></div>
          {o && <div className="sv-detail">
            <div><small>Procedimiento realizado</small>{x.zones || x.technique ? <>{x.zones && <div className="sv-kv"><b>Zona</b><span>{x.zones}</span></div>}{x.technique && <div className="sv-kv"><b>Técnica</b>{bullets(x.technique)}</div>}</> : <span className="muted">Sin datos registrados</span>}</div>
            <div><small>Productos e insumos</small>{x.products?.length ? <ul className="sv-ul">{x.products.map((p: any, k: number) => <li key={k}>{prodLine(p)}</li>)}</ul> : <span className="muted">Sin productos</span>}</div>
            <div><small>Observaciones</small>{x.observations || x.evolution || x.recommendations ? <>{x.observations && bullets(x.observations)}{x.evolution && <div className="sv-kv"><b>Evolución</b>{bullets(x.evolution)}</div>}{x.recommendations && <div className="sv-kv"><b>Recomendaciones</b>{bullets(x.recommendations)}</div>}</> : <span className="muted">Sin observaciones</span>}</div>
            {measBlock(x)}
            {(can('sessions', 'edit') || can('sessions', 'delete') || can('sales', 'create')) && <div className="sv-dact">{can('sales', 'create') && <button type="button" className="btn sm" onClick={() => setChg(x.id)}>Cobrar</button>}{can('sessions', 'edit') && <button type="button" className="btn sm" onClick={() => setEdit({ s: x, label: `${x.treatment?.name ?? ''} · Sesión ${i + 1} de ${Math.max(totalN, list.length)}` })}>Editar</button>}{can('sessions', 'delete') && <button type="button" className="btn sm" style={{ color: 'var(--bad)' }} onClick={() => annul(x)}>Anular</button>}</div>}
          </div>}
        </div>); })}
      {ap.map((a, j) => <div key={a.id} className="sv-sess sv-prog"><div className="sv-r"><b>Sesión {list.length + j + 1} de {Math.max(totalN, list.length + ap.length)}</b><span>{fmtDate(a.startsAt)} · {hm24(a.startsAt)}</span><span><span className={'sv-st ' + (a.status === 'confirmed' ? 'cf' : 'pg')}>{a.status === 'confirmed' ? 'Confirmada' : 'Programada'}</span></span><span>{a.physiotherapist?.fullName ?? '—'}</span>
        <span className="sv-ac">{can('sessions', 'create') ? <button type="button" className="btn primary sm" onClick={() => setReg({ appointmentId: a.id, physiotherapistId: a.physiotherapistId, treatmentId: tid })}>Registrar sesión</button> : null}</span></div></div>)}
    </div>);

  if (loading) return <div className="empty">Cargando…</div>;
  return (
    <div className="sv">
      <Err msg={err} />
      <div className="sv-sel">
        <div><label className="f">Paquete o tratamiento suelto</label>
          <Select className="input" value={sel || 'all'} onChange={(e) => setSel(e.target.value)}>
            <option value="all">Todas las sesiones</option>
            {groups.map((g) => <option key={g.key} value={g.key}>{g.name} · ID {g.id}</option>)}
          </Select>
          <div className="muted small">{cur ? `${KIND[cur.kind]}${cur.code ? ' · ' + cur.code : ''}` : 'Todas las sesiones del paciente'}</div></div>
        <div className="sv-sum"><div>{rowsShown.length} {rowsShown.length === 1 ? 'tratamiento' : 'tratamientos'}</div><div>{done} de {total} {total === 1 ? 'sesión realizada' : 'sesiones realizadas'}</div></div>
      </div>
      {!shown.length && !orphans.length && <div className="empty">Este paciente aún no tiene tratamientos ni sesiones.</div>}
      {shown.map((g) => { const multiG = (sel === 'all' || !sel) && shown.length > 1; const go = openG[g.key] ?? true;
        const gd = g.rows.reduce((a, r) => a + (sesBy[r.id]?.length ?? 0), 0); const gt = g.rows.reduce((a, r) => a + Math.max(r.totalSessions, sesBy[r.id]?.length ?? 0), 0);
        return (
        <div key={g.key} className={multiG ? 'sv-pk' : undefined}>
          {multiG && <button type="button" className="sv-gh" aria-expanded={go} onClick={() => setOpenG({ ...openG, [g.key]: !go })}><span className="sv-chip"><span className="sv-id">{g.id}</span><b>{g.name}</b><small>{g.code ? `${g.code} · ` : ''}{gd} de {gt}</small><Icon name="arrow" size={14} /></span><span className="sv-ln" /></button>}
          {go && <div className={multiG ? 'sv-pin' : undefined}>
          {g.rows.map((r) => { const list = sesBy[r.id] ?? []; const ap = (apptBy[r.id] ?? []).slice(0, Math.max(0, r.totalSessions - list.length)); const o = openT[r.id] ?? (sel !== 'all' && !!sel); const n = Math.max(r.totalSessions, list.length);
            return (
              <section key={r.id} className="sv-card">
                <button type="button" className="sv-th" aria-expanded={o} onClick={() => setOpenT({ ...openT, [r.id]: !o })}><b>{r.treatment?.name}</b><span>{list.length} de {n} realizadas{(['scheduled', 'confirmed'] as const).map((st) => { const k = ap.filter((a) => a.status === st).length; return k ? <span key={st} className={'sv-cnt ' + st}> · {k} {st === 'confirmed' ? (k === 1 ? 'confirmada' : 'confirmadas') : (k === 1 ? 'programada' : 'programadas')}</span> : null; })} <Icon name="arrow" size={16} /></span></button>
                {o && (list.length || ap.length ? sessionRows(list, r.totalSessions, ap, r.treatmentId) : <div className="muted" style={{ padding: '12px 16px' }}>Aún no hay sesiones realizadas de este tratamiento.</div>)}
              </section>); })}
          </div>}
        </div>); })}
      {(sel === 'all' || !sel) && orphans.length > 0 && (
        <section className="sv-card"><button type="button" className="sv-th" aria-expanded={openT['__o'] ?? false} onClick={() => setOpenT({ ...openT, __o: !(openT['__o'] ?? false) })}><b>Sesiones sin compra asociada</b><span>{orphans.length} {orphans.length === 1 ? 'realizada' : 'realizadas'} <Icon name="arrow" size={16} /></span></button>
          {(openT['__o'] ?? false) && sessionRows([...orphans].sort((a, b) => +new Date(a.sessionAt) - +new Date(b.sessionAt)), 0)}</section>)}
      {reg && <SessionModal patientId={patientId} prefill={reg} onClose={() => setReg(null)} onDone={() => { setReg(null); load(); onChange(); }} />}
      {chg && <ChargeModal patientId={patientId} sessionId={chg} onClose={() => setChg(undefined)} onDone={(id) => { setChg(undefined); setRcp(id); }} />}
      {rcp && <ReceiptDetail id={rcp} onClose={() => setRcp(undefined)} />}
      {edit && <EditSessionModal session={edit.s} label={edit.label} onClose={() => setEdit(undefined)} onDone={() => { load(); onChange(); }} />}
    </div>
  );
}
