'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Icon } from '@/components/Icon';
import { Err, Modal, Pill } from '@/components/ui';
import { Select } from '@/components/Select';
import { SaleDetail } from '../sales';
import { PurchaseReceiptModal } from './PurchaseReceipt';
import { ConsentModal } from './ConsentModal';
import { SessionModal } from '@/components/SessionForm';
import { fmtDate, fmtDateTime, money } from '@/lib/format';

const hm24 = (d: string | Date) => new Date(d).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/La_Paz' });

const norm = (x: string) => (x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const DOTS = <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>;
const CHART = <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="4" y="12" width="4" height="8" rx="1" /><rect x="10" y="7" width="4" height="13" rx="1" /><rect x="16" y="3" width="4" height="17" rx="1" /></svg>;
const PAUSE = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M10 9v6M14 9v6" /></svg>;
const DOC = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></svg>;
const HIST = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 12a8.500 8.500 0 1 0 2.600-6.100M3.500 4v4.500H8M12 8v4.500l3 1.800" /></svg>;
const BAN = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M5.600 5.600l12.800 12.800" /></svg>;
const CAL = <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.500" y="5" width="17" height="15" rx="2.500" /><path d="M3.500 10h17M8 3v4M16 3v4" /></svg>;

type Group = { kind: 'custom' | 'spa' | 'single'; pkg: any; key: string; id: string; noteId: string | null; name: string; code: string | null; rows: any[]; start: string; end: string | null; status: 'active' | 'paused' | 'cancelled' | 'finished'; total: number; used: number; sessions: number };
const STATUS: Record<Group['status'], { label: string; cls: string }> = { active: { label: 'Activo', cls: 'ok' }, paused: { label: 'En pausa', cls: 'warn' }, cancelled: { label: 'Anulada', cls: 'bad' }, finished: { label: 'Finalizada', cls: 'mute' } };

const SV = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
const I_BACK = <svg {...SV} width="18" height="18"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>;
const I_USER = <svg {...SV} width="18" height="18"><circle cx="12" cy="8" r="3.800" /><path d="M5 20c.8-3.600 3.600-5.500 7-5.500s6.200 1.900 7 5.500" /></svg>;
const I_LAYERS = <svg {...SV} width="44" height="44"><path d="M12 3.500l9 4.500-9 4.500-9-4.500z" /><path d="M3 12.200l9 4.500 9-4.500" /><path d="M3 16.400l9 4.500 9-4.500" /></svg>;
const I_LOTUS = <svg {...SV} width="44" height="44"><path d="M12 5c2.300 2 3.400 4.300 3.400 6.800S14.300 16.200 12 18c-2.300-1.800-3.400-3.700-3.400-6.200S9.700 7 12 5z" /><path d="M8.600 12.500C6.500 11.200 4.500 11.300 3 12c.2 3.200 2.500 6.200 6.500 6.500M15.400 12.500c2.100-1.300 4.100-1.200 5.600-.5-.2 3.200-2.500 6.200-6.500 6.500" /></svg>;
const I_INFO = <svg {...SV} width="26" height="26"><circle cx="12" cy="12" r="9" /><path d="M12 11v5.500M12 7.800v.01" /></svg>;
const I_ARROW = <svg {...SV} width="20" height="20"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

/** Ventana flotante «Tratamientos más adquiridos» */
function TopModal({ groups, patient, onClose, onPick }: { groups: Group[]; patient: any; onClose: () => void; onPick: (name: string) => void }) {
  const [per, setPer] = useState('all');
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  const live = useMemo(() => {
    const from = per === 'all' ? null : new Date(Date.now() - Number(per) * 864e5).toISOString().slice(0, 10);
    return groups.filter((g) => g.status !== 'cancelled' && (!from || g.start >= from));
  }, [groups, per]);
  const rank = useMemo(() => {
    const m = new Map<string, number>();
    for (const g of live) for (const n of new Set(g.rows.map((r) => r.treatment?.name).filter(Boolean))) m.set(n, (m.get(n) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
  }, [live]);
  const max = rank[0]?.[1] ?? 1;
  const pname = patient ? (patient.fullName ?? [patient.firstName, patient.lastName].filter(Boolean).join(' ')) : '';
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide pv-modal" role="dialog" aria-label="Tratamientos más adquiridos">
        <button type="button" className="pv-back" onClick={onClose}>{I_BACK} Volver a servicios adquiridos</button>
        <div className="pv-mh"><div><h2>Tratamientos más adquiridos</h2><p className="muted">Historial de adquisiciones del paciente</p></div>
          <div className="pv-per"><Select className="input" aria-label="Periodo" value={per} onChange={(e) => setPer(e.target.value)}><option value="all">Periodo: Todo el historial</option><option value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option><option value="365">Últimos 12 meses</option></Select></div></div>
        {patient && <span className="pv-chip">{I_USER} {pname} · {patient.code}</span>}
        <div className="pv-kpis"><div className="pv-kpi">{I_LAYERS}<div><b>{live.length}</b><span>Adquisiciones confirmadas</span></div></div>
          <div className="pv-kpi">{I_LOTUS}<div><b>{rank.length}</b><span>Tratamientos distintos</span></div></div></div>
        <div className="pv-rank"><h3>Frecuencia por tratamiento</h3><div className="muted">Ordenado de mayor a menor</div>
          {!rank.length ? <div className="muted" style={{ padding: '14px 0' }}>Aún no hay adquisiciones en este periodo.</div> : rank.map(([n, c], i) => (
            <div key={n} className={'pv-rk' + (i === 0 ? ' top' : '')}><span className="pv-n">{i + 1}</span><b className="pv-nm">{n}{i === 0 && rank.length > 1 && c > (rank[1]?.[1] ?? 0) && <em className="pv-tag">Más adquirido</em>}</b>
              <div className="pv-bar"><i style={{ width: `${(c / max) * 100}%` }} /></div><span className="pv-c">{c} {c === 1 ? 'vez' : 'veces'}</span>
              <button type="button" className="btn pv-va" onClick={() => onPick(n)}>Ver adquisiciones</button></div>))}
          <div className="pv-note">{I_INFO}<div><b>Cada adquisición cuenta una vez por tratamiento, también cuando está incluido en un paquete.</b><div className="muted small">No se cuentan sesiones ni compras anuladas.</div></div></div></div>
        <button type="button" className="pv-all" onClick={() => onPick('')}><span>Ver todas las adquisiciones {I_ARROW}</span></button>
      </div>
    </div>
  );
}

/** Historial de sesiones realizadas de una compra */
function HistoryModal({ g, patientId, onClose }: { g: Group; patientId: string; onClose: () => void }) {
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  useEffect(() => { api('/sessions', { query: { patientId, limit: 500 } }).then((r) => setRows(r.data.filter((s: any) => g.rows.some((x) => x.id === s.patientTreatmentId)).sort((a: any, b: any) => +new Date(a.sessionAt) - +new Date(b.sessionAt)))).catch((e) => setErr(e.message)); }, [g, patientId]);
  return (
    <Modal title={`Historial · ${g.name}`} onClose={onClose}>
      <div className="stack"><Err msg={err} />
        {rows === null ? <div className="muted">Cargando…</div> : !rows.length ? <div className="card muted">Aún no se realizaron sesiones de esta compra.</div>
          : <div className="table-wrap"><table className="t"><thead><tr><th>Fecha</th><th>Tratamiento</th><th>N.º</th><th>Fisioterapeuta</th></tr></thead><tbody>
            {rows.map((s) => <tr key={s.id}><td className="nowrap">{fmtDateTime(s.sessionAt)}</td><td>{s.treatment?.name}</td><td>{s.sessionNumber ?? '—'}</td><td>{s.physiotherapist?.fullName ?? '—'}</td></tr>)}</tbody></table></div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={onClose}>Cerrar</button></div></div>
    </Modal>
  );
}

export function PurchasesView({ patientId, patient, refreshKey, onNew, onRebuy, onChange, annul }: { patientId: string; patient?: any; refreshKey: number; onNew?: () => void; onRebuy?: (pkg: any) => void; onChange: () => void; annul: (row: any, after: () => void) => void }) {
  const { can } = useAuth();
  const canSales = can('sales', 'view');   // el personal clínico ve los tratamientos y sesiones, pero no los importes ni las ventas
  const [last, setLast] = useState<Record<string, any>>({});
  const [sesBy, setSesBy] = useState<Record<string, any[]>>({}); const [apptBy, setApptBy] = useState<Record<string, any[]>>({}); const [reg, setReg] = useState<any>(null);
  const [sOpen, setSOpen] = useState<Record<string, boolean>>(() => (typeof window !== 'undefined' ? (window as any).__pvSOpen : null) ?? {});
  useEffect(() => { (window as any).__pvSOpen = sOpen; }, [sOpen]);
  const [pts, setPts] = useState<any[]>([]); const [notes, setNotes] = useState<Record<string, any>>({}); const [loading, setLoading] = useState(true); const [err, setErr] = useState('');
  const [kindF, setKindF] = useState<'all' | 'spa' | 'custom' | 'single'>('all'); const [tab, setTab] = useState<'live' | 'paused' | 'cancelled'>('live'); const [q, setQ] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>(() => (typeof window !== 'undefined' ? (window as any).__pvOpen : null) ?? {});
  useEffect(() => { (window as any).__pvOpen = open; }, [open]); const [cons, setCons] = useState<any[]>([]); const [consG, setConsG] = useState<Group | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [top, setTop] = useState(false); const [detail, setDetail] = useState<string>(); const [hist, setHist] = useState<Group>(); const [rcpt, setRcpt] = useState<string>();
  const load = () => {
    setLoading(true);
    Promise.all([api('/patient-treatments', { query: { patientId, limit: 500 } }), canSales ? api('/sales', { query: { patientId, limit: 500 } }) : Promise.resolve({ data: [] }), api('/sessions', { query: { patientId, limit: 500 } }).catch(() => ({ data: [] })), can('appointments', 'view') ? api('/appointments', { query: { patientId, limit: 500 } }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] })])
      .then(([a, b, c, ap]) => {
        const sb: Record<string, any[]> = {}; for (const x of c.data) if (x.patientTreatmentId) (sb[x.patientTreatmentId] ??= []).push(x); for (const k in sb) sb[k].sort((x, y) => +new Date(x.sessionAt) - +new Date(y.sessionAt)); setSesBy(sb);
        const ab: Record<string, any[]> = {}; for (const x of ap.data) if (['scheduled', 'confirmed'].includes(x.status)) for (const id of new Set<string>([x.patientTreatmentId, ...(x.services ?? []).map((v: any) => v.ptId)].filter(Boolean))) (ab[id] ??= []).push(x); for (const k in ab) ab[k].sort((x, y) => +new Date(x.startsAt) - +new Date(y.startsAt)); setApptBy(ab);
        setPts(a.data); setNotes(Object.fromEntries(b.data.map((n: any) => [n.id, n])));
        const m: Record<string, any> = {}; for (const x of c.data) if (x.patientTreatmentId && (!m[x.patientTreatmentId] || +new Date(x.sessionAt) > +new Date(m[x.patientTreatmentId].sessionAt))) m[x.patientTreatmentId] = x;
        setLast(m);
      }).then(() => (can('consents', 'view') ? api('/consents', { query: { patientId, limit: 300 } }).then((r) => setCons(r.data)).catch(() => {}) : undefined)).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [patientId, refreshKey]);
  useEffect(() => { const h = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.pv-menu')) setMenu(null); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);

  const goSession = (x: any, n: number, total: number, name: string) => { (window as any).__spaFocus = { id: x.id, label: `${name} · sesión ${n} de ${total}` }; window.dispatchEvent(new CustomEvent('patient-tab', { detail: 'sessions' })); window.dispatchEvent(new CustomEvent('session-focus')); };
  const sessionsPanel = (r: any) => {
    const done = sesBy[r.id] ?? []; const total = Math.max(r.totalSessions, done.length); const name = r.treatment?.name ?? 'Tratamiento';
    const ap = (apptBy[r.id] ?? []).slice(0, Math.max(0, r.totalSessions - done.length)); const open = r.status !== 'cancelled' && r.status !== 'finished';
    const rows: any[] = [];
    done.forEach((x, i) => rows.push(<div key={x.id} className="pv-sr"><b>Sesión {i + 1} de {total}</b><span><span className="pv-st ok">Realizada</span></span><span>{fmtDate(x.sessionAt)}<div className="muted">{hm24(x.sessionAt)}</div></span><span>{x.physiotherapist?.fullName ?? '—'}</span><span className="right"><button type="button" className="btn sm" onClick={() => goSession(x, i + 1, total, name)}>Ver registro</button></span></div>));
    ap.forEach((a, j) => rows.push(<div key={a.id} className="pv-sr"><b>Sesión {done.length + j + 1} de {total}</b><span><span className="pv-st pr">Programada</span></span><span>{fmtDate(a.startsAt)}<div className="muted">{hm24(a.startsAt)}</div></span><span>{a.physiotherapist?.fullName ?? '—'}</span><span className="right">{can('sessions', 'create') ? <button type="button" className="btn primary sm" onClick={() => setReg({ appointmentId: a.id, physiotherapistId: a.physiotherapistId, treatmentId: r.treatmentId })}>Registrar sesión</button> : null}</span></div>));
    if (open) for (let k = done.length + ap.length; k < total; k++) rows.push(<div key={'p' + k} className="pv-sr"><b>Sesión {k + 1} de {total}</b><span><span className="pv-st pe">Pendiente</span></span><span className="muted">Sin cita</span><span>—</span><span className="right">{can('appointments', 'create') ? <button type="button" className="btn sm" onClick={() => window.dispatchEvent(new CustomEvent('patient-new-appt'))}>Agendar cita</button> : null}</span></div>);
    return <div className="pv-spanel"><h4>Sesiones de {name}</h4>
      <div className="pv-sh"><span>Sesión</span><span>Estado</span><span>Fecha y hora</span><span>Fisioterapeuta</span><span className="right">Acción</span></div>
      {rows.length ? rows : <div className="muted" style={{ padding: 12 }}>Sin sesiones registradas.</div>}</div>;
  };

  const groups: Group[] = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const r of pts) { const k = r.saleNoteId ?? `pt:${r.id}`; m.set(k, [...(m.get(k) ?? []), r]); }
    const list = [...m.entries()].map(([key, rows]) => {
      rows.sort((a, b) => String(a.treatment?.name).localeCompare(String(b.treatment?.name), 'es'));
      const f = rows[0]; const note = f.saleNoteId ? notes[f.saleNoteId] : null; const pk = f.package;
      const all = rows.every((r) => r.status === 'cancelled'); const live = rows.filter((r) => r.status !== 'cancelled');
      const status: Group['status'] = all ? 'cancelled' : live.every((r) => r.status === 'suspended') ? 'paused' : live.every((r) => r.status === 'finished') ? 'finished' : 'active';
      const sorted = rows.map((r) => r.startDate).sort(); const ends = rows.map((r) => r.expiresAt).filter(Boolean).sort();
      return { kind: pk ? (pk.custom ? 'custom' : 'spa') : 'single', pkg: pk ?? null, key, id: '', noteId: f.saleNoteId ?? null, name: pk ? (pk.custom ? String(pk.name).split(' · ')[0] : pk.name) : f.treatment?.name ?? 'Tratamiento', code: pk?.code ?? f.treatment?.code ?? null, rows,
        start: sorted[0], end: ends.length ? ends[ends.length - 1] : null, status, total: note ? Number(note.total) : rows.reduce((s, r) => s + Number(r.price ?? 0), 0),
        used: rows.reduce((s, r) => s + r.usedSessions, 0), sessions: rows.reduce((s, r) => s + r.totalSessions, 0) } as Group;
    }).sort((a, b) => a.start.localeCompare(b.start) || a.key.localeCompare(b.key));
    return list.map((g, i) => ({ ...g, id: String(i + 1).padStart(3, '0') }));
  }, [pts, notes]);

  const inTab = (g: Group) => tab === 'cancelled' ? g.status === 'cancelled' : tab === 'paused' ? g.status === 'paused' : g.status === 'active' || g.status === 'finished';
  const cnt = { live: groups.filter((g) => g.status === 'active' || g.status === 'finished').length, paused: groups.filter((g) => g.status === 'paused').length, cancelled: groups.filter((g) => g.status === 'cancelled').length };
  const term = norm(q.trim());
  const kcnt = { all: 0, spa: 0, custom: 0, single: 0 }; for (const g of groups) if (inTab(g)) { kcnt.all++; kcnt[g.kind]++; }
  const shown = groups.filter((g) => inTab(g) && (kindF === 'all' || g.kind === kindF) && (!term || norm(`${g.id} ${g.name} ${g.code ?? ''} ${g.rows.map((r) => r.treatment?.name).join(' ')}`).includes(term))).reverse();
  const confirmed = groups.filter((g) => g.status !== 'cancelled').length;

  async function setPaused(g: Group, pause: boolean) {
    setMenu(null); if (pause && !confirm(`¿Pausar «${g.name}»? No se podrán registrar sesiones hasta reactivarlo.`)) return;
    try { for (const r of g.rows) if (!['cancelled', 'finished'].includes(r.status)) await api(`/patient-treatments/${r.id}`, { method: 'PATCH', body: { status: pause ? 'suspended' : (r.usedSessions ? 'in_progress' : 'active') } }); load(); onChange(); } catch (e: any) { setErr(e.message); }
  }
  function pick(name: string) {
    setTop(false); setQ(name);
    if (!name) { setTab('live'); return; }
    const has = (t: typeof tab) => groups.some((g) => (t === 'cancelled' ? g.status === 'cancelled' : t === 'paused' ? g.status === 'paused' : g.status === 'active' || g.status === 'finished') && g.rows.some((r) => r.treatment?.name === name));
    setTab(has('live') ? 'live' : has('paused') ? 'paused' : 'live');
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row between wrap" style={{ gap: 14 }}>
        <div><h2 className="pv-h">Servicios adquiridos</h2><p className="muted" style={{ margin: '2px 0 0' }}>Consulta tus compras, sesiones y vigencia.</p></div>
        <div className="row wrap" style={{ gap: 10 }}>
          <div className="pv-total"><Icon name="layers" size={22} /><div><div>Total de adquisiciones: <b>{confirmed}</b></div><small className="muted">Desde su registro</small></div></div>
          <button className="btn pv-topbtn" onClick={() => setTop(true)}>{CHART} Tratamientos más adquiridos</button>
        </div>
      </div>
      <div className="pkg-bar">
        <div className="seg pv-tabs">
          <button className={tab === 'live' ? 'on' : ''} onClick={() => setTab('live')}>Vigentes <span className="pv-n2">{cnt.live}</span></button>
          <button className={tab === 'paused' ? 'on' : ''} onClick={() => setTab('paused')}>En pausa{cnt.paused > 0 && <span className="pv-n2">{cnt.paused}</span>}</button>
          <button className={tab === 'cancelled' ? 'on' : ''} onClick={() => setTab('cancelled')}>Anuladas{cnt.cancelled > 0 && <span className="pv-n2">{cnt.cancelled}</span>}</button>
        </div>
        <div className="tr-search grow pv-search"><Icon name="search" size={16} /><input className="input" placeholder="Buscar compra o tratamiento…" aria-label="Buscar compra o tratamiento" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {onNew && <button className="btn primary pv-new" onClick={onNew}>+ Nueva compra</button>}
      </div>
      {groups.length > 0 && (
        <div className="pv-kinds" role="group" aria-label="Tipo de compra"><span className="muted small">Tipo:</span>
          {([['all', 'Todos'], ['spa', 'Paquetes del spa'], ['custom', 'Personalizados'], ['single', 'Sueltos']] as const).map(([k, l]) => <button key={k} type="button" className={kindF === k ? 'on' : ''} onClick={() => setKindF(k)}>{l} <span>{kcnt[k]}</span></button>)}
        </div>
      )}
      <Err msg={err} />
      {!shown.length ? <div className="card muted">{loading ? 'Cargando…' : term ? 'Ninguna compra coincide con la búsqueda.' : tab === 'live' ? 'Este paciente aún no tiene compras vigentes.' : tab === 'paused' ? 'No hay compras en pausa.' : 'No hay compras anuladas.'}</div>
        : shown.map((g) => { const st = STATUS[g.status]; const isOpen = !!open[g.key]; const multi = g.rows.length > 1;
          return (
            <article key={g.key} className={'pv-card' + (g.status === 'cancelled' ? ' off' : '')}>
              <div className="pv-head">
                <div className="pv-id"><small>ID:</small><b>{g.id}</b></div>
                <div className="pv-title"><h3>{g.name} <span className={'pv-kind ' + g.kind}>{g.kind === 'custom' ? 'Personalizado' : g.kind === 'spa' ? 'Paquete del spa' : 'Suelto'}</span></h3><div className="muted small">{g.code ?? (multi ? 'Compra' : 'Tratamiento individual')}</div></div>
                <div className="pv-dates">{isOpen || !multi ? <><span>{CAL} Inicio: {fmtDate(g.start)}</span>{g.end && <span>{CAL} Vence: {fmtDate(g.end)}</span>}</> : <span className="pv-sum"><b>{g.rows.length} tratamientos</b><small>{g.sessions - g.used} {g.sessions - g.used === 1 ? 'sesión pendiente' : 'sesiones pendientes'}</small></span>}</div>
                <Pill value={g.status === 'active' ? 'active' : g.status === 'paused' ? 'suspended' : g.status === 'cancelled' ? 'cancelled' : 'finished'} label={st.label} />
                {canSales && <div className="pv-tot"><small>Total</small><b>{money(g.total)}</b></div>}
                <div className="pv-act">
                  {can('measurements', 'view') && <button type="button" className="btn pv-evo" onClick={() => window.dispatchEvent(new CustomEvent('patient-tab', { detail: 'measures' }))}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg> Ver evolución</button>}
                  {g.noteId && canSales && <button className="btn" onClick={() => { (window as any).__spaPayFocus = g.noteId; window.dispatchEvent(new CustomEvent('patient-tab', { detail: 'payments' })); window.dispatchEvent(new CustomEvent('pay-focus')); }}><Icon name="eye" size={16} /> Ver pagos</button>}
                  {g.status !== 'cancelled' && (can('consents', 'view') || can('files', 'view')) && (() => { const c = cons.find((x) => x.purchaseKey === g.key); const ok = c?.status === 'signed'; return <button className={'btn icon pv-doc ' + (ok ? 'ok' : 'pend')} data-tip="Consentimiento" title={ok ? 'Consentimiento adjuntado' : 'Consentimiento pendiente de adjuntar'} aria-label="Consentimiento informado" onClick={() => setConsG(g)}>{DOC}</button>; })()}
                  <div className="pv-menu"><button className="btn icon" aria-label="Acciones de la compra" onClick={() => setMenu(menu === g.key ? null : g.key)}>{DOTS}</button>
                    {menu === g.key && <div className="pv-dd"><div className="pv-dd-h">Acciones de la compra</div>
                      {g.status !== 'cancelled' && can('patient-treatments', 'edit') && g.status !== 'finished' && <button onClick={() => setPaused(g, g.status !== 'paused')}>{PAUSE} {g.status === 'paused' ? 'Reactivar paquete' : 'Pausar paquete'}</button>}
                      <button onClick={() => { setMenu(null); setHist(g); }}>{HIST} Ver historial</button>
                      {g.kind === 'custom' && g.pkg && onRebuy && g.status !== 'cancelled' && <button onClick={() => { setMenu(null); onRebuy(g.pkg); }}>{DOC} Volver a comprar</button>}
                      {g.noteId && can('sales', 'view') && <button onClick={() => { setMenu(null); setRcpt(g.noteId ?? undefined); }}>{DOC} Comprobante de compra</button>}
                      {g.status !== 'cancelled' && g.noteId && can('sales', 'edit') && <button className="bad" onClick={() => { setMenu(null); annul({ saleNoteId: g.noteId, usedSessions: g.used, name: g.name }, () => { load(); onChange(); }); }}>{BAN} Anular compra</button>}
                      <div className="pv-dd-f">Las acciones se aplican a toda la compra.</div></div>}</div>
                  <button className={'btn icon pv-chev' + (isOpen ? ' open' : '')} title={isOpen ? 'Ocultar tratamientos' : 'Ver tratamientos'} data-tip={isOpen ? 'Ocultar tratamientos' : 'Ver tratamientos'} aria-label={isOpen ? 'Ocultar tratamientos' : 'Ver tratamientos'} aria-expanded={isOpen} onClick={() => setOpen({ ...open, [g.key]: !isOpen })}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
                </div>
              </div>
              {isOpen && <div className="pv-body">
                <div className="table-wrap"><table className="t pv-t"><thead><tr><th className="c-tr">Tratamiento</th><th className="c-se">Sesiones</th><th className="c-ul">Última sesión</th><th className="right c-ac">Acción</th></tr></thead><tbody>
                  {g.rows.map((r) => { const so = !!sOpen[r.id]; return <>
                    <tr key={r.id}><td><b>{r.treatment?.name}</b></td>
                      <td><div className="pv-prog"><i style={{ width: `${r.totalSessions ? (r.usedSessions / r.totalSessions) * 100 : 0}%` }} /></div><div className="small muted">{r.usedSessions} de {r.totalSessions} realizadas · {r.totalSessions - r.usedSessions} pendientes</div></td>
                      <td className="small">{last[r.id] ? <>{fmtDate(last[r.id].sessionAt)}<div className="muted">{last[r.id].physiotherapist?.fullName ?? '—'}</div></> : <span className="muted">Sin sesiones</span>}</td>
                      <td className="right pv-acts"><button type="button" className={'btn pv-sbtn' + (so ? ' open' : '')} aria-expanded={so} onClick={() => setSOpen({ ...sOpen, [r.id]: !so })}>Sesiones <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button></td></tr>
                    {so && <tr key={r.id + 's'} className="pv-srow"><td colSpan={4}>{sessionsPanel(r)}</td></tr>}
                  </>; })}</tbody></table></div>
                <div className="pv-foot">{CAL} {g.used} de {g.sessions} sesiones realizadas</div></div>}
            </article>); })}
      {top && <TopModal groups={groups} patient={patient} onClose={() => setTop(false)} onPick={pick} />}
      {detail && <SaleDetail id={detail} onClose={() => setDetail(undefined)} />}
      {rcpt && <PurchaseReceiptModal saleNoteId={rcpt} onClose={() => setRcpt(undefined)} />}
      {reg && <SessionModal patientId={patientId} prefill={reg} onClose={() => setReg(null)} onDone={() => { setReg(null); load(); onChange(); }} />}
      {consG && <ConsentModal patientId={patientId} group={consG} consent={cons.find((x) => x.purchaseKey === consG.key) ?? null} onClose={() => setConsG(null)} onSaved={load} />}
      {hist && <HistoryModal g={hist} patientId={patientId} onClose={() => setHist(undefined)} />}
    </div>
  );
}
