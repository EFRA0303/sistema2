'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FormModal } from './CrudTable';

/** Confirmar / asistencia / cancelar / reprogramar una cita */
export function AppointmentActions({ row, reload }: { row: any; reload: () => void }) {
  const { can } = useAuth();
  const [resched, setResched] = useState(false);
  const [err, setErr] = useState('');
  if (!can('appointments', 'edit')) return null;
  const set = async (status: string, reason?: string) => { try { await api(`/appointments/${row.id}/status`, { method: 'PATCH', body: { status, reason } }); reload(); } catch (e: any) { setErr(e.message); alert(e.message); } };
  const open = ['scheduled', 'confirmed'].includes(row.status);
  return (
    <>
      {err && <span className="small" style={{ color: 'var(--bad)' }}>{err}</span>}
      {row.status === 'scheduled' && <button className="btn link" onClick={() => set('confirmed')}>Confirmar</button>}
      {open && <button className="btn link" onClick={() => set('attended')}>Asistió</button>}
      {open && <button className="btn link" onClick={() => set('no_show')}>No asistió</button>}
      {open && <button className="btn link" onClick={() => setResched(true)}>Reprogramar</button>}
      {open && <button className="btn link" style={{ color: 'var(--bad)' }} onClick={() => { const r = prompt('Motivo de la cancelación:'); if (r !== null) set('cancelled', r); }}>Cancelar</button>}
      {resched && <FormModal title="Reprogramar cita" submitLabel="Reprogramar" fields={[{ name: 'startsAt', label: 'Nueva fecha y hora', type: 'datetime', required: true }]} initial={{ id: row.id, startsAt: row.startsAt }}
        onSubmit={async (b) => { await api(`/appointments/${row.id}/reschedule`, { method: 'PATCH', body: { startsAt: b.startsAt } }); reload(); }} onClose={() => setResched(false)} />}
    </>
  );
}
