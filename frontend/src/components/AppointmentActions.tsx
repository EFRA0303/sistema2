'use client';
import { SessionModal } from '@/components/patient/tabs3';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FormModal } from './CrudTable';
import { ApptSlots } from './ApptSlots';
import { Modal } from './ui';
import { Icon } from './Icon';
import { Select } from './Select';
import { apptSvc } from '@/lib/format';
import { loadCfg } from './WhatsAppButton';
import { apptWhen, launchWhatsApp, waNumber } from '@/lib/whatsapp';
import { PHYSIO_FIELD } from '@/lib/patientFields';

/** Reprogramar con el selector visual de disponibilidad (mantiene la duración de la cita). `cause='absence'`: la origina el spa, no cuenta como reprogramación del paciente. */
export function RescheduleModal({ row, cause, reason, onClose, onDone }: { row: any; cause?: 'absence'; reason?: string; onClose: () => void; onDone: () => void }) {
  const { can } = useAuth(); const staff = can('absences', 'create');   // recepción/administración pueden elegir otro fisioterapeuta
  const dur = Math.max(5, Math.round((+new Date(row.endsAt) - +new Date(row.startsAt)) / 60000));
  const who = `${row.patient?.firstName ?? ''} ${row.patient?.lastName ?? ''}`.trim();
  return (
    <FormModal title="Reprogramar cita" submitLabel="Reprogramar" wide
      fields={[
        { ...PHYSIO_FIELD, required: true, hidden: !staff, help: staff ? 'Puede dejar el mismo o elegir otro fisioterapeuta' : undefined },
        { name: 'startsAt', label: 'Nueva fecha y hora', type: 'datetime', required: true, hidden: true, requiredMsg: 'Elija el nuevo día y hora en el calendario de disponibilidad.' },
        { name: 'endsAt', label: 'Fin', type: 'datetime', hidden: true },
      ]}
      initial={{ id: row.id, physiotherapistId: row.physiotherapistId, startsAt: '' }}
      notes={(v, set) => (
        <>
          <div className="svc-dur" style={{ marginBottom: 4 }}>
            {who && <><b>{who}</b> · </>}{apptSvc(row, 'Cita')} · <b>{dur} min</b> · hoy está en {apptWhen(row.startsAt).fecha}, {apptWhen(row.startsAt).hora}
          </div>
          <ApptSlots values={v} set={set} forceDur={dur} />
        </>
      )}
      onSubmit={async (b) => { await api(`/appointments/${row.id}/reschedule`, { method: 'PATCH', body: { startsAt: b.startsAt, ...(staff && b.physiotherapistId ? { physiotherapistId: b.physiotherapistId } : {}), ...(b.endsAt ? { endsAt: b.endsAt } : {}), ...(cause ? { cause } : {}), ...(reason ? { reason } : {}) } }); onDone(); }}
      onClose={onClose} />
  );
}

/** Pasa la cita a otro fisioterapeuta que esté libre a esa misma hora. Avisar al paciente es opcional (WhatsApp). */
export function ReassignModal({ row, onClose, onDone }: { row: any; onClose: () => void; onDone: () => void }) {
  const [alts, setAlts] = useState<{ id: string; fullName: string; specialty: boolean }[] | null>(null);
  const [to, setTo] = useState(''); const [reason, setReason] = useState(`Ausencia de ${row.physiotherapist?.fullName ?? 'la fisioterapeuta'}`);
  const [notify, setNotify] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any>(null); const [text, setText] = useState(''); const [msg, setMsg] = useState('');
  useEffect(() => { api(`/appointments/${row.id}/alternatives`).then((r: any) => setAlts(r.data)).catch((e) => { setErr(e.message); setAlts([]); }); }, [row.id]);
  const num = waNumber(row.patient?.phone);
  async function save() {
    setBusy(true); setErr('');
    try {
      const r = await api(`/appointments/${row.id}/reassign`, { method: 'PATCH', body: { physiotherapistId: to, reason } });
      if (notify && num) {
        const cfg = await loadCfg().catch(() => null); const w = apptWhen(r.startsAt);
        setText(`Hola ${(r.patient?.firstName ?? '').split(' ')[0]}, le informamos que su cita del ${w.fecha} a las ${w.hora} (${r.treatment?.name || 'Cita'}) será atendida por ${r.physiotherapist?.fullName} en lugar de ${row.physiotherapist?.fullName}, por motivos de fuerza mayor. Disculpe las molestias.${cfg?.name ? `\n\n${cfg.name}` : ''}`);
        setDone(r);
      } else { onDone(); }
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function send() { const r = await launchWhatsApp(num, text); if (r === 'desktop') onDone(); else if (r === 'web') setMsg('Se abrió WhatsApp Web con el mensaje escrito. Pulsa Enviar en WhatsApp.'); else setMsg('El navegador bloqueó la ventana. Permite ventanas emergentes e inténtalo de nuevo.'); }
  const when = apptWhen(row.startsAt);
  if (done) return (
    <Modal title="Cita cambiada de fisioterapeuta" onClose={onDone}>
      <p className="okmsg" style={{ marginTop: 0 }}>✔ Ahora la atiende <b>{done.physiotherapist?.fullName}</b>. Avisar al paciente es opcional.</p>
      <label className="f">Mensaje para WhatsApp (puedes editarlo)</label>
      <textarea className="input" rows={7} value={text} onChange={(e) => setText(e.target.value)} />
      {msg && <p className="small" style={{ color: 'var(--warn)' }}>{msg}</p>}
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn" onClick={onDone}>Ahora no</button><button className="btn primary" onClick={send}>Enviar por WhatsApp</button></div>
    </Modal>
  );
  return (
    <Modal title="Cambiar de fisioterapeuta" onClose={onClose}>
      <p className="svc-dur" style={{ marginTop: 0 }}><b>{row.patient?.firstName} {row.patient?.lastName}</b> · {apptSvc(row, 'Cita')} · {when.fecha}, {when.hora} · hoy con <b>{row.physiotherapist?.fullName}</b></p>
      {alts === null ? <p className="muted">Buscando quién está libre a esa hora…</p>
        : !alts.length ? <div className="err">Nadie está libre a esa hora. Use «Reprogramar» para buscar otro día u hora.</div> : (
          <div className="stack" style={{ gap: 10 }}>
            <div><label className="f req">Fisioterapeuta que la cubrirá (libres a esa hora)</label>
              <Select className="input" value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">— Seleccione —</option>{alts.map((a) => <option key={a.id} value={a.id}>{a.fullName}{a.specialty ? ' · especialista en este servicio' : ''}</option>)}
              </Select></div>
            <div><label className="f">Motivo</label><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} /></div>
            <label className="row"><input type="checkbox" checked={notify} disabled={!num} onChange={(e) => setNotify(e.target.checked)} /> Avisar al paciente por WhatsApp (opcional){!num && <span className="small muted"> · sin teléfono válido</span>}</label>
          </div>
        )}
      {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={!to || busy} onClick={save}>{busy ? 'Guardando…' : 'Cambiar de fisioterapeuta'}</button></div>
    </Modal>
  );
}

/** Propone otro horario del mismo día (con cualquier fisioterapeuta libre), lo reserva 6 h y deja listo el mensaje de WhatsApp para consultar al paciente. */
export function ProposeModal({ row, onClose, onDone }: { row: any; onClose: () => void; onDone: () => void }) {
  const [opts, setOpts] = useState<any[] | null>(null); const [sel, setSel] = useState(-1); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any>(null); const [text, setText] = useState(''); const [msg, setMsg] = useState('');
  useEffect(() => { api(`/appointments/${row.id}/proposals`).then((r: any) => setOpts(r.data)).catch((e) => { setErr(e.message); setOpts([]); }); }, [row.id]);
  const num = waNumber(row.patient?.phone);
  const hm = (v: string) => new Date(v).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false });
  async function reserve() {
    const o = opts![sel]; setBusy(true); setErr('');
    try {
      await api(`/appointments/${row.id}/propose`, { method: 'PATCH', body: { physiotherapistId: o.physiotherapistId, startsAt: o.startsAt } });
      const cfg = await loadCfg().catch(() => null); const w = apptWhen(o.startsAt);
      setText(`Hola ${(row.patient?.firstName ?? '').split(' ')[0]}, lamentamos informarle que su fisioterapeuta no podrá atenderle ese día. ¿Le acomoda el ${w.fecha} a las ${w.hora} con ${o.fullName}? Si no le conviene, indíquenos otro día y hora que le sea posible. Disculpe las molestias.${cfg?.name ? `\n\n${cfg.name}` : ''}`);
      setDone(o);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function send() { const r = await launchWhatsApp(num, text); if (r === 'desktop') onDone(); else if (r === 'web') setMsg('Se abrió WhatsApp Web con el mensaje escrito. Pulsa Enviar en WhatsApp.'); else setMsg('El navegador bloqueó la ventana. Permite ventanas emergentes e inténtalo de nuevo.'); }
  const when = apptWhen(row.startsAt);
  if (done) return (
    <Modal title="Horario reservado para consultar" onClose={onDone}>
      <p className="okmsg" style={{ marginTop: 0 }}>✔ Se reservó <b>{hm(done.startsAt)}–{hm(done.endsAt)} con {done.fullName}</b> por 6 horas, a la espera de la respuesta del paciente. Cuando responda, use «Aplicar horario» (si aceptó) o «No aceptó» en la lista.</p>
      {num ? (<><label className="f">Mensaje para WhatsApp (puedes editarlo)</label><textarea className="input" rows={8} value={text} onChange={(e) => setText(e.target.value)} />{msg && <p className="small" style={{ color: 'var(--warn)' }}>{msg}</p>}</>)
        : <p className="muted">El paciente no tiene un teléfono válido registrado: llámele para consultarle.</p>}
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn" onClick={onDone}>Cerrar</button>{num && <button className="btn primary" onClick={send}>Enviar por WhatsApp</button>}</div>
    </Modal>
  );
  return (
    <Modal title="Buscar otro horario" onClose={onClose}>
      <p className="svc-dur" style={{ marginTop: 0 }}><b>{row.patient?.firstName} {row.patient?.lastName}</b> · {apptSvc(row, 'Cita')} · hoy {when.fecha}, {when.hora}</p>
      {opts === null ? <p className="muted">Buscando horarios libres ese día…</p>
        : !opts.length ? <div className="err">No hay horarios libres ese día con ningún fisioterapeuta. Use «Reprogramar» para ofrecer otro día.</div> : (
          <div className="stack" style={{ gap: 8 }}>
            <label className="f">Horarios libres cercanos a la hora original (elija uno para consultarle al paciente)</label>
            {opts.map((o, i) => (
              <label key={i} className={'row opt-pick' + (sel === i ? ' on' : '')}><input type="radio" name="op" checked={sel === i} onChange={() => setSel(i)} />
                <b>{hm(o.startsAt)} – {hm(o.endsAt)}</b> · {o.fullName}{o.specialty && <span className="pill ok" style={{ marginLeft: 6 }}>especialista</span>}</label>
            ))}
          </div>
        )}
      {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={sel < 0 || busy} onClick={reserve}>{busy ? 'Reservando…' : 'Reservar y preparar mensaje'}</button></div>
    </Modal>
  );
}

/** Confirmar / asistencia / cancelar / reprogramar / cambiar de fisioterapeuta una cita */
export function AppointmentActions({ row, reload, absenceReason, menu }: { row: any; reload: () => void; absenceReason?: string; menu?: boolean }) {
  const { can, user } = useAuth();
  const [resched, setResched] = useState(false); const [reassign, setReassign] = useState(false); const [propose, setPropose] = useState(false);
  const [err, setErr] = useState('');
  const [rec, setRec] = useState(false); const [pop, setPop] = useState<{ top: number; right: number } | null>(null);
  useEffect(() => { if (!pop) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && setPop(null); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [pop]);
  if (!can('appointments', 'edit')) return null;
  // el fisioterapeuta solo gestiona sus propias citas (en Citas ve las de todos, pero sin acciones sobre las de sus colegas)
  if (user?.physiotherapistId && !can('absences', 'create') && row.physiotherapistId !== user.physiotherapistId) return null;
  const set = async (status: string, reason?: string) => { try { await api(`/appointments/${row.id}/status`, { method: 'PATCH', body: { status, reason } }); reload(); } catch (e: any) { setErr(e.message); alert(e.message); } };
  const open = ['scheduled', 'confirmed'].includes(row.status);
  if (menu && !open) return null;   // en el menú «•••» solo aparece si la cita tiene acciones disponibles
  const btns = (
    <>
      {!menu && !absenceReason && open && can('sessions', 'create') && <button className="btn sm primary" onClick={() => setRec(true)}>Registrar sesión</button>}
      {!absenceReason && row.status === 'scheduled' && <button className="btn link" onClick={() => set('confirmed')}>Confirmar</button>}
      {!absenceReason && open && <button className="btn link" onClick={() => set('attended')}>Asistió</button>}
      {!absenceReason && open && <button className="btn link" onClick={() => set('no_show')}>No asistió</button>}
      {open && <button className="btn link" title={row.rescheduleCount >= 2 ? 'Ya se reprogramó 2 veces: solo el administrador puede volver a reprogramarla' : row.rescheduleCount ? `Reprogramada ${row.rescheduleCount} de 2 veces permitidas` : undefined} onClick={() => setResched(true)}>Reprogramar</button>}
      {!menu && open && can('absences', 'create') && <button className="btn link" onClick={() => setReassign(true)}>Cambiar fisioterapeuta</button>}
      {open && absenceReason && can('absences', 'create') && <button className="btn link" onClick={() => setPropose(true)}>Buscar otro horario</button>}
      {open && <button className="btn link" style={{ color: 'var(--bad)' }} onClick={() => { const r = prompt('Motivo de la cancelación:'); if (r !== null) set('cancelled', r); }}>Cancelar</button>}
    </>
  );
  return (
    <>
      {err && <span className="small" style={{ color: 'var(--bad)' }}>{err}</span>}
      {menu ? (
        <div className="ap-act">
          <div className="ap-top">
            {open && can('sessions', 'create') && <button type="button" className="btn sm primary" onClick={() => setRec(true)}>Registrar sesión</button>}
            <button type="button" className="ap-dots" aria-label="Acciones de la cita" aria-haspopup="menu" onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setPop({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) }); }}>•••</button>
          {pop && <><div className="ap-back" onClick={() => setPop(null)} /><div className="ap-pop" role="menu" style={{ top: Math.min(pop.top, window.innerHeight - 300), right: pop.right }} onClick={() => setPop(null)}>{btns}</div></>}
          </div>
          {open && can('absences', 'create') && <button type="button" className="ap-lk" onClick={() => setReassign(true)}><Icon name="physios" size={14} /> Cambiar fisioterapeuta</button>}
        </div>
      ) : btns}
      {rec && <SessionModal patientId={row.patientId} prefill={{ appointmentId: row.id, physiotherapistId: row.physiotherapistId, treatmentId: row.treatmentId }} onClose={() => setRec(false)} onDone={() => { setRec(false); reload(); }} />}
      {resched && <RescheduleModal row={row} cause={absenceReason ? 'absence' : undefined} reason={absenceReason} onClose={() => setResched(false)} onDone={() => { setResched(false); reload(); }} />}
      {propose && <ProposeModal row={row} onClose={() => setPropose(false)} onDone={() => { setPropose(false); reload(); }} />}
      {reassign && <ReassignModal row={row} onClose={() => setReassign(false)} onDone={() => { setReassign(false); reload(); }} />}
    </>
  );
}
