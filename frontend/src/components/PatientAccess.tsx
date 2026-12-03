'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Err, Modal } from '@/components/ui';

/** Acceso al portal del paciente: lo crea y administra solo quien puede gestionar usuarios (administrador). */
export function PatientAccess({ patient, compact }: { compact?: boolean; patient: { id: string; firstName: string; lastName: string; email?: string | null } }) {
  const [acc, setAcc] = useState<any>(null); const [open, setOpen] = useState(false); const [loaded, setLoaded] = useState(false);
  const load = useCallback(() => api('/users', { query: { patientId: patient.id, limit: 1 } }).then((r: any) => setAcc((r.data ?? r)[0] ?? null)).finally(() => setLoaded(true)), [patient.id]);
  useEffect(() => { load(); }, [load]);
  const [email, setEmail] = useState(patient.email ?? ''); const [password, setPassword] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  if (!loaded) return null;

  async function save() {
    setBusy(true); setErr('');
    try {
      if (acc) await api(`/users/${acc.id}`, { method: 'PATCH', body: { password } });
      else {
        const roles = await api('/roles', { query: { limit: 100 } }); const role = (roles.data ?? roles).find((r: any) => r.name === 'Paciente');
        if (!role) throw new Error('No existe el rol Paciente');
        await api('/users', { method: 'POST', body: { email, password, fullName: `${patient.firstName} ${patient.lastName}`, roleId: role.id, patientId: patient.id, status: 'active' } });
      }
      setOpen(false); setPassword(''); load();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function setStatus(status: string) { await api(`/users/${acc.id}`, { method: 'PATCH', body: { status } }); load(); }

  const KEY = <svg viewBox="0 0 24 24" aria-hidden="true" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3M14 9l2 2" /></svg>;
  const tip = acc ? (acc.active ? 'Portal activo · cambiar contraseña' : 'Portal de baja · gestionar acceso') : 'Dar acceso al portal';
  return (
    <>
      {compact
        ? <button type="button" className={'ib' + (acc ? (acc.active ? ' on' : ' off') : '')} data-tip={tip} aria-label={tip} onClick={() => { setOpen(true); setErr(''); }}>{KEY}</button>
        : acc
        ? <span className="row" style={{ gap: 6 }}><span className={'pill ' + (acc.status === 'active' || acc.active ? 'ok' : 'warn')}>Portal: {acc.status === 'blocked' ? 'bloqueado' : acc.active ? 'activo' : 'de baja'}</span>
            <button className="btn sm" onClick={() => { setOpen(true); setErr(''); }}>Cambiar contraseña</button>
            <button className="btn sm" onClick={() => setStatus(acc.active ? 'inactive' : 'active')}>{acc.active ? 'Dar de baja' : 'Reactivar'}</button></span>
        : <button className="btn sm" onClick={() => { setOpen(true); setErr(''); }}>Dar acceso al portal</button>}
      {open && (
        <Modal title={acc ? 'Contraseña del portal' : 'Acceso al portal del paciente'} onClose={() => setOpen(false)}>
          <div className="stack">
            {!acc && <p className="muted small">{patient.firstName} podrá entrar para reservar citas (tratamiento, paquete o promoción) y ver sus tratamientos. No verá nada más del sistema.</p>}
            {!acc && <label>Correo de acceso<input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="paciente@correo.com" /></label>}
            <label>{acc ? 'Nueva contraseña' : 'Contraseña inicial'}<input className="input" type="text" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mínimo 8 caracteres" autoComplete="off" /></label>
            <Err msg={err} />
            <div className="row" style={{ justifyContent: 'flex-end' }}>{acc && compact && <button className="btn" style={{ marginRight: 'auto' }} onClick={async () => { await setStatus(acc.active ? 'inactive' : 'active'); setOpen(false); }}>{acc.active ? 'Dar de baja el acceso' : 'Reactivar acceso'}</button>}<button className="btn" onClick={() => setOpen(false)}>Cancelar</button><button className="btn primary" disabled={busy || password.length < 8 || (!acc && !email)} onClick={save}>{busy ? 'Guardando…' : 'Guardar'}</button></div>
          </div>
        </Modal>
      )}
    </>
  );
}
