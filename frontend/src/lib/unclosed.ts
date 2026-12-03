'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Una cita queda «por cerrar» cuando terminó hace más de 1 hora y sigue Programada/Confirmada. */
export const LATE_MIN = 60;
export const isLate = (r: { status: string; endsAt: string }) => ['scheduled', 'confirmed'].includes(r.status) && Date.now() > +new Date(r.endsAt) + LATE_MIN * 60000;
export const stLabel = (r: any, labels: Record<string, string>) => (isLate(r) ? 'Por cerrar' : labels[r.status]);

/** Citas por cerrar en tiempo real (se refresca cada minuto). El fisioterapeuta recibe solo las suyas; recepción/administración, todas. */
export function useUnclosed() {
  const { can } = useAuth(); const ok = can('appointments', 'view');
  const [rows, setRows] = useState<any[]>([]);
  const load = useCallback(() => { if (ok) api('/appointments/unclosed/list').then((r: any) => setRows(r.data)).catch(() => {}); }, [ok]);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  return { rows, reload: load };
}
