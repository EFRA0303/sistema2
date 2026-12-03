'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FormModal } from './CrudTable';
import { AppointmentActions } from './AppointmentActions';
import { WhatsAppButton } from './WhatsAppButton';
import { Modal, Pill } from './ui';
import { Icon } from './Icon';
import { PHYSIO_FIELD } from '@/lib/patientFields';
import { L, apptSvc, fmtDate, fmtTime } from '@/lib/format';

const ymd = (v: string) => new Date(new Date(v).getTime() - 4 * 3600000).toISOString().slice(0, 10);   // día en hora de Bolivia
const span = (a: any) => { const s = ymd(a.startsAt), e = ymd(a.endsAt); return s === e ? fmtDate(s) : `${fmtDate(s)} → ${fmtDate(e)}`; };
const REASONS = ['Enfermedad', 'Emergencia familiar', 'Imprevisto personal', 'Otro'].map((x) => ({ value: x, label: x }));

/** Citas que quedaron sin fisioterapeuta por una ausencia: cada una se pasa a otro fisioterapeuta, se reprograma o se cancela. */
function Affected({ absenceId, onClose, onChange }: { absenceId: string; onClose: () => void; onChange: () => void }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  const load = useCallback(() => { api(`/availability/absences/${absenceId}/affected`).then(setD).catch((e) => setErr(e.message)); }, [absenceId]);
  useEffect(load, [load]);
  const reload = () => { load(); onChange(); };
  const reason = d ? `Ausencia de ${d.absence.physiotherapist?.fullName}` : undefined;
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => { api('/physiotherapists?limit=100').then((r: any) => setNames(Object.fromEntries((r.data ?? r).map((p: any) => [p.id, p.fullName])))).catch(() => {}); }, []);
  const nameOf = (id: string) => names[id] ?? 'otro fisioterapeuta';
  const live = (a: any) => !!a.proposal && Date.now() - +new Date(a.proposal.createdAt) < 6 * 3600000;
  const hm = (v: string) => new Date(v).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false });
  const left = (v: string) => { const h = (+new Date(v) - Date.now()) / 3600000; return h < 0 ? 'ya pasó' : h < 24 ? `falta${h < 2 ? ' menos de 2 h' : ` ${Math.round(h)} h`} · urgente` : `faltan ${Math.floor(h / 24)} día(s)`; };
  async function act(a: any, what: 'accept' | 'clear') {
    try { await api(`/appointments/${a.id}/proposal/${what}`, { method: 'PATCH' }); reload(); } catch (e: any) { alert(e.message); }
  }
  return (
    <Modal title={d ? `Citas afectadas · ${d.absence.physiotherapist?.fullName} · ${span(d.absence)}` : 'Citas afectadas'} onClose={onClose} wide>
      {err && <div className="err">{err}</div>}
      {!d ? <div className="empty">Cargando…</div> : (
        <>
          <p className={d.affected.length ? 'svc-dur' : 'okmsg'} style={{ marginTop: 0 }}>
            {d.affected.length ? <>Quedan <b>{d.affected.length}</b> cita(s) por resolver{d.affected.some(live) ? <> (<b>{d.affected.filter(live).length}</b> consultando al paciente)</> : ''}. Primero intente <b>cambiar de fisioterapeuta</b> (conserva el día y la hora); si nadie puede cubrirla, use <b>Buscar otro horario</b> el mismo día y, si el paciente no puede, <b>reprograme</b>. Avisar al paciente es opcional.</> : '✔ No quedan citas por resolver para esta ausencia.'}
          </p>
          {d.affected.length > 0 && (
            <div className="table-wrap"><table className="t"><thead><tr><th>Fecha y hora</th><th>Paciente</th><th>Servicio</th><th>Estado</th><th></th></tr></thead><tbody>
              {d.affected.map((a: any) => (
                <tr key={a.id}>
                  <td className="nowrap">{fmtDate(a.startsAt)} {fmtTime(a.startsAt)}–{fmtTime(a.endsAt)}</td>
                  <td><Link href={`/patients/${a.patientId}`}>{a.patient?.firstName} {a.patient?.lastName}</Link></td>
                  <td>{apptSvc(a, '—')}</td>
                  <td><Pill value={a.status} label={L.appointment[a.status]} />
                    {live(a) ? <div className="small" style={{ marginTop: 4 }}><span className="pill warn">Consultando al paciente</span><br />{hm(a.proposal.startsAt)}–{hm(a.proposal.endsAt)} con {nameOf(a.proposal.physiotherapistId)}</div> : <div className="small muted" style={{ marginTop: 4 }}>Sin resolver · {left(a.startsAt)}</div>}</td>
                  <td className="right"><div className="row wrap" style={{ justifyContent: 'flex-end', gap: 4 }}>
                    <WhatsAppButton phone={a.patient?.phone} firstName={a.patient?.firstName} lastName={a.patient?.lastName} appointment={{ startsAt: a.startsAt, service: a.treatment?.name }} />
                    {live(a) && <><button className="btn sm primary" onClick={() => act(a, 'accept')}>Aplicar horario</button><button className="btn link" onClick={() => act(a, 'clear')}>No aceptó</button></>}
                    <AppointmentActions row={a} reload={reload} absenceReason={reason} />
                  </div></td>
                </tr>
              ))}
            </tbody></table></div>
          )}
        </>
      )}
    </Modal>
  );
}

export function Absences() {
  const { can } = useAuth();
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const [add, setAdd] = useState(false); const [view, setView] = useState<string | null>(null);
  const load = useCallback(() => { api('/availability/absences').then((r: any) => setRows(r.data)).catch((e) => setErr(e.message)); }, []);
  useEffect(load, [load]);
  const today = new Date().toISOString().slice(0, 10);
  async function remove(a: any) {
    if (!confirm('¿Quitar esta ausencia? El fisioterapeuta volverá a estar disponible para reservas en esas fechas.')) return;
    try { await api(`/availability/absences/${a.id}`, { method: 'DELETE' }); load(); } catch (e: any) { alert(e.message); }
  }
  return (
    <div className="card">
      <div className="row between wrap" style={{ marginBottom: 10 }}>
        <div><h3 style={{ margin: 0 }}>Ausencias de fisioterapeutas</h3><div className="small muted">Registre cuando un fisioterapeuta no pueda venir: se bloquean sus reservas y se listan las citas a resolver.</div></div>
        {can('absences', 'create') && <button className="btn primary" onClick={() => setAdd(true)}>+ Registrar ausencia</button>}
      </div>
      {err && <div className="err">{err}</div>}
      {rows && !rows.length && <div className="empty">No hay ausencias registradas</div>}
      {rows && rows.length > 0 && (
        <div className="table-wrap"><table className="t"><thead><tr><th>Fisioterapeuta</th><th>Fecha</th><th>Motivo</th><th>Citas por resolver</th><th></th></tr></thead><tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td><b>{a.physiotherapist?.fullName}</b></td><td className="nowrap">{span(a)}{ymd(a.endsAt) < today && <span className="small muted"> · pasada</span>}</td><td>{a.reason}</td>
              <td>{a.pending > 0 ? <span className="pill warn">{a.pending} pendiente(s)</span> : <span className="pill ok">Todo resuelto</span>}</td>
              <td className="right nowrap"><button className="btn link" onClick={() => setView(a.id)}>Ver citas afectadas</button>
                {can('absences', 'delete') && <button className="btn link icon-del" title="Quitar ausencia" aria-label="Quitar ausencia" onClick={() => remove(a)}><Icon name="trash" size={16} /></button>}</td>
            </tr>
          ))}
        </tbody></table></div>
      )}
      {add && (
        <FormModal title="Registrar ausencia" submitLabel="Registrar y ver citas afectadas"
          fields={[
            { ...PHYSIO_FIELD, required: true },
            { name: 'date', label: 'Desde el día', type: 'date', required: true, default: today },
            { name: 'endDate', label: 'Hasta el día', type: 'date', help: 'Vacío = solo ese día' },
            { name: 'reason', label: 'Motivo', type: 'select', options: REASONS, required: true, default: 'Enfermedad' },
            { name: 'detail', label: 'Detalle (opcional)', type: 'text', full: true },
          ]}
          onSubmit={async (b) => {
            const r = await api('/availability/absences', { method: 'POST', body: { physiotherapistId: b.physiotherapistId, date: b.date, endDate: b.endDate || undefined, reason: b.detail ? `${b.reason}: ${b.detail}` : b.reason } });
            load(); setView(r.absence.id);
          }}
          onClose={() => setAdd(false)} />
      )}
      {view && <Affected absenceId={view} onClose={() => { setView(null); load(); }} onChange={load} />}
    </div>
  );
}
