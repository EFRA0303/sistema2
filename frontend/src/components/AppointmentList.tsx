'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Icon } from '@/components/Icon';
import { Avatar } from '@/components/Avatar';
import { Select } from '@/components/Select';
import { Pill } from '@/components/ui';
import { FormModal } from '@/components/CrudTable';
import { ApptSlots } from '@/components/ApptSlots';
import { RescheduleModal, ReassignModal } from '@/components/AppointmentActions';
import { SessionModal, APPT_FIELDS } from '@/components/patient/tabs3';
import { L, fmtTime } from '@/lib/format';
import { isLate, stLabel } from '@/lib/unclosed';

const PAGE = 10;
const dayFmt = (d: string) => new Date(d).toLocaleDateString('es-BO', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '');
const mins = (r: any) => Math.round((+new Date(r.endsAt) - +new Date(r.startsAt)) / 60000);
const initials = (n: string) => n.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

/** Lista de citas: buscador, profesional, estado, rango de fechas, acciones por fila y paginación. */
export function AppointmentList({ onCreated }: { onCreated?: (row: any) => void }) {
  const { can, user } = useAuth();
  const ownId = user?.physiotherapistId && !can('absences', 'create') ? user.physiotherapistId : '';
  const [rows, setRows] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [err, setErr] = useState('');
  const [physios, setPhysios] = useState<any[]>([]);
  const [q, setQ] = useState(''); const [ph, setPh] = useState(ownId); const [st, setSt] = useState('');
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [dates, setDates] = useState(false);
  const [page, setPage] = useState(1);
  const [menu, setMenu] = useState<string | null>(null);
  const [modal, setModal] = useState<{ kind: string; row?: any } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (ownId) setPh((p) => p || ownId); }, [ownId]);
  useEffect(() => { api('/physiotherapists', { query: { limit: 1000 } }).then((r: any) => setPhysios(r.data ?? r)).catch(() => {}); }, []);
  useEffect(() => {
    const h = (e: MouseEvent) => { const t = e.target as HTMLElement; if (!t.closest('.al-menu') && !t.closest('.al-pop')) { setMenu(null); setDates(false); } };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    const query: any = { limit: 1000 };
    if (ph) query.physiotherapistId = ph;
    if (st && st !== 'late') query.status = st;
    if (from) query.from = new Date(`${from}T00:00:00-04:00`).toISOString();
    if (to) query.to = new Date(`${to}T23:59:59-04:00`).toISOString();
    api('/appointments', { query }).then((r: any) => { setRows(r.data ?? []); setErr(''); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [ph, st, from, to]);
  useEffect(() => { load(); setPage(1); }, [load]);
  useEffect(() => { setPage(1); }, [q, st]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => (st === 'late' ? isLate(r) : true) && (!t || `${r.patient?.firstName ?? ''} ${r.patient?.lastName ?? ''} ${r.patient?.code ?? ''} ${r.treatment?.name ?? ''}`.toLowerCase().includes(t)))
      .sort((a, b) => +new Date(b.startsAt) - +new Date(a.startsAt));
  }, [rows, q, st]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)); const cur = Math.min(page, pages);
  const view = shown.slice((cur - 1) * PAGE, cur * PAGE);
  const range = from || to ? `${from ? dayFmt(from + 'T12:00:00') : '…'} – ${to ? dayFmt(to + 'T12:00:00') : '…'}` : '';
  const done = () => { setModal(null); load(); };

  async function setStatus(r: any, status: string, reason?: string) { try { await api(`/appointments/${r.id}/status`, { method: 'PATCH', body: { status, reason } }); load(); } catch (e: any) { alert(e.message); } }
  const mine = (r: any) => !ownId || r.physiotherapistId === ownId;   // el fisioterapeuta solo gestiona sus citas
  const canEdit = can('appointments', 'edit');

  return (
    <div className="al">
      <div className="al-bar">
        <div className="al-search"><Icon name="search" size={16} /><input className="input" placeholder="Buscar paciente o tratamiento…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="al-sel"><Select className="input" value={ph} onChange={(e) => { setPh(e.target.value); setPage(1); }}>
          <option value="">Todos los profesionales</option>{physios.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
        </Select></div>
        <div className="al-sel"><Select className="input" value={st} onChange={(e) => setSt(e.target.value)}>
          <option value="">Todos los estados</option><option value="late">Pendientes de cierre</option>
          {Object.entries(L.appointment).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select></div>
        <div className="al-pop">
          <button className={'btn' + (range ? ' primary' : '')} onClick={() => setDates((d) => !d)}><Icon name="calendar" size={16} /> {range || 'Filtrar fechas'}</button>
          {dates && (
            <div className="al-popbox">
              <label className="f">Desde</label><input type="date" className="input" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
              <label className="f" style={{ marginTop: 8 }}>Hasta</label><input type="date" className="input" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
                <button className="btn sm" onClick={() => { setFrom(''); setTo(''); }}>Limpiar</button>
                <button className="btn sm primary" onClick={() => setDates(false)}>Aplicar</button>
              </div>
            </div>
          )}
        </div>
        {can('appointments', 'create') && <button className="btn primary" onClick={() => setModal({ kind: 'new' })}>+ Nueva cita</button>}
      </div>
      {ownId && ph === ownId && <p className="small muted" style={{ margin: '0 0 8px' }}>Mostrando sus citas. Cambie «Profesional» para ver las de otros.</p>}
      {err && <div className="err">{err}</div>}
      <div className="card al-card">
        <div className="table-wrap" style={{ border: 0, boxShadow: "none" }}><table className="t al-t">
          <thead><tr><th>Fecha y horario</th><th>Paciente</th><th>Tratamiento</th><th>Profesional</th><th>Estado</th><th>Acciones</th></tr></thead>
          <tbody>
            {view.map((r) => {
              const open = ['scheduled', 'confirmed'].includes(r.status); const name = `${r.patient?.firstName ?? ''} ${r.patient?.lastName ?? ''}`.trim();
              return (
                <tr key={r.id}>
                  <td><div className="al-when"><Icon name="calendar" size={18} /><div><b>{dayFmt(r.startsAt)}</b><div className="small muted">{fmtTime(r.startsAt)}–{fmtTime(r.endsAt)}</div><div className="small muted">{mins(r)} min</div></div></div></td>
                  <td><div className="al-pt"><Avatar kind="patients" id={r.patientId} photoAt={r.patient?.photoAt} name={name || initials(name)} size={36} /><div><Link href={`/patients/${r.patientId}`}><b>{name}</b></Link><div className="small muted">{r.patient?.code ?? ''}</div></div></div></td>
                  <td>{r.treatment?.name ?? '—'}</td>
                  <td><span className="al-ph"><Icon name="physios" size={15} /> {r.physiotherapist?.fullName}</span></td>
                  <td><Pill value={isLate(r) ? 'warn' : r.status} label={stLabel(r, L.appointment)} />{r.rescheduleCount > 0 && <div className="small muted">reprog. {r.rescheduleCount}x</div>}</td>
                  <td><div className="al-act">
                    {canEdit && open && mine(r) && can('sessions', 'create') && <button className="btn sm primary" onClick={() => setModal({ kind: 'session', row: r })}>Registrar sesión</button>}
                    <div className="al-menu">
                      <button className="btn sm al-dots" aria-label="Más acciones" onClick={() => setMenu(menu === r.id ? null : r.id)}>···</button>
                      {menu === r.id && (
                        <div className="al-dd" onClick={() => setMenu(null)}>
                          <Link href={`/patients/${r.patientId}`}>Ver detalle</Link>
                          {canEdit && mine(r) && open && <>
                            {r.status === 'scheduled' && <button onClick={() => setStatus(r, 'confirmed')}>Confirmar cita</button>}
                            <button onClick={() => setModal({ kind: 'edit', row: r })}>Editar cita</button>
                            <button onClick={() => setModal({ kind: 'resched', row: r })}>Reprogramar</button>
                            {can('absences', 'create') && <button onClick={() => setModal({ kind: 'reassign', row: r })}>Cambiar fisioterapeuta</button>}
                            <button onClick={() => setStatus(r, 'no_show')}>No asistió</button>
                            <button className="bad" onClick={() => { const m = prompt('Motivo de la cancelación:'); if (m !== null) setStatus(r, 'cancelled', m); }}>Cancelar cita</button>
                          </>}
                        </div>
                      )}
                    </div>
                  </div></td>
                </tr>
              );
            })}
            {!view.length && <tr><td colSpan={6} className="empty">{loading ? 'Cargando…' : 'No hay citas con estos filtros'}</td></tr>}
          </tbody>
        </table></div>
        <div className="al-foot">
          <span className="small muted">Mostrando {view.length} de {shown.length} {shown.length === 1 ? 'cita' : 'citas'} · La asistencia se registra al documentar la sesión.</span>
          {pages > 1 && <div className="al-pager">
            <button className="btn sm" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>‹</button>
            <span className="small">{cur} / {pages}</span>
            <button className="btn sm" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>›</button>
          </div>}
        </div>
      </div>

      {modal?.kind === 'session' && <SessionModal patientId={modal.row.patientId} prefill={{ appointmentId: modal.row.id, physiotherapistId: modal.row.physiotherapistId, treatmentId: modal.row.treatmentId }} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'resched' && <RescheduleModal row={modal.row} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'reassign' && <ReassignModal row={modal.row} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'new' && <FormModal title="Nueva cita" wide fields={APPT_FIELDS as any} notes={(v, set) => <ApptSlots values={v} set={set} />}
        onSubmit={async (b) => { const res = await api('/appointments', { method: 'POST', body: b }); onCreated?.(res); done(); }} onClose={() => setModal(null)} />}
      {modal?.kind === 'edit' && <FormModal title="Editar cita" wide fields={APPT_FIELDS as any} initial={{ ...modal.row, startsAt: modal.row.startsAt }} notes={(v, set) => <ApptSlots values={v} set={set} />}
        onSubmit={async (b) => { await api(`/appointments/${modal.row.id}`, { method: 'PATCH', body: b }); done(); }} onClose={() => setModal(null)} />}
    </div>
  );
}
