'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

export interface StatusOpt { value: any; label: string; tone: 'ok' | 'info' | 'warn' | 'bad' | 'mute'; disabled?: boolean; hint?: string; ask?: 'reason' | 'reasonDate'; resume?: boolean }
const COLOR: Record<string, string> = { ok: 'var(--ok)', info: 'var(--info)', warn: 'var(--warn)', bad: 'var(--bad)', mute: 'var(--muted)' };

/** Opciones listas: activo/inactivo (campo `active`) */
export const ACTIVE_OPTS = (on = 'Activo', off = 'Inactivo'): StatusOpt[] => [{ value: true, label: on, tone: 'ok' }, { value: false, label: off, tone: 'mute' }];
/** Estados del paciente (para mostrar la etiqueta) */
export const PATIENT_OPTS: StatusOpt[] = [
  { value: 'active', label: 'Activo', tone: 'ok' }, { value: 'in_treatment', label: 'En tratamiento', tone: 'info' }, { value: 'paused', label: 'En pausa', tone: 'warn' },
  { value: 'inactive', label: 'Inactivo', tone: 'mute' }, { value: 'blocked', label: 'Bloqueado', tone: 'bad' }];
/**
 * Menú de estado del paciente: activo, en tratamiento e inactivo los calcula el sistema; la pausa la pone el equipo
 * (con motivo y fecha estimada de regreso) y el bloqueo solo el administrador (con motivo). Quitar la pausa o el bloqueo
 * devuelve el cálculo automático.
 */
export const patientMenu = (status: string, admin: boolean): StatusOpt[] => {
  const auto = 'Lo calcula el sistema';
  const m: StatusOpt[] = PATIENT_OPTS.map((o) => o.value === 'paused' ? { ...o, ask: 'reasonDate' as const, hint: 'Motivo y fecha de regreso' }
    : o.value === 'blocked' ? { ...o, ask: 'reason' as const, disabled: !admin, hint: admin ? 'Por deuda u otro motivo' : 'Solo el administrador' }
    : { ...o, disabled: true, hint: auto });
  if (status === 'paused' || (status === 'blocked' && admin)) m.push({ value: 'auto', label: status === 'blocked' ? 'Desbloquear' : 'Quitar la pausa', tone: 'ok', resume: true, hint: 'Vuelve al cálculo automático' });
  return m;
};
export const ACCOUNT_OPTS: StatusOpt[] = [{ value: 'active', label: 'Activo', tone: 'ok' }, { value: 'blocked', label: 'Bloqueado', tone: 'bad' }, { value: 'inactive', label: 'De baja', tone: 'mute' }];

/**
 * Estado como etiqueta de color con menú «Cambiar estado». Se guarda al elegir (PATCH al registro).
 * Sin permiso de edición se muestra solo la etiqueta.
 */
export function StatusMenu({ endpoint, row, field = 'status', options, display, canEdit, onDone, current, tip }: {
  endpoint: string; row: any; field?: string; options: StatusOpt[]; display?: StatusOpt[]; canEdit: boolean; onDone?: (v: any) => void; current?: any; tip?: string;
}) {
  const val = current !== undefined ? current : row[field];
  const [v, setV] = useState<any>(val); const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => { setV(val); }, [val]);
  useEffect(() => {
    if (!open) return;
    const close = (e?: Event) => { if (e && (e.target as HTMLElement)?.closest?.('.stm-menu')) return; setOpen(false); };
    const onScroll = (e: Event) => { if (e.target === document || e.target === document.documentElement) setOpen(false); };
    document.addEventListener('mousedown', close); window.addEventListener('scroll', onScroll, true); window.addEventListener('resize', close);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); window.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', close); window.removeEventListener('keydown', k); };
  }, [open]);
  const [ask, setAsk] = useState<StatusOpt | null>(null); const [reason, setReason] = useState(''); const [until, setUntil] = useState('');
  const cur = (display ?? options).find((o) => o.value === v) ?? { value: v, label: String(v ?? '—'), tone: 'mute' as const };
  const pill = <span className={'pill ' + cur.tone} title={tip}>{cur.label}{canEdit && <span className="stm-chev"> ⌄</span>}</span>;
  if (!canEdit) return pill;
  async function pick(o: StatusOpt, extra?: any) {
    setOpen(false); if (o.disabled || (o.value === v && !o.resume) || busy) return;
    if (o.ask && !extra) { setReason(''); setUntil(''); setAsk(o); return; }
    const prev = v; setBusy(true); setErr('');
    try {
      const res: any = await api(`/${endpoint}/${row.id}`, { method: 'PATCH', body: { [field]: o.value, ...extra } });
      const nv = res && res[field] !== undefined ? res[field] : o.value; setV(nv); Object.assign(row, res && typeof res === 'object' ? res : { [field]: nv }); setAsk(null); onDone?.(nv);
    } catch (e: any) { setV(prev); setErr(e.message || 'No se pudo cambiar'); } finally { setBusy(false); }
  }
  function toggle(e: React.MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    const r = btn.current!.getBoundingClientRect(); const h = options.length * 38 + 44;
    setPos({ x: Math.min(r.left, window.innerWidth - 220), y: r.bottom + h > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4 });
    setOpen((o) => !o);
  }
  return (
    <span className="stm" onClick={(e) => e.stopPropagation()}>
      <button ref={btn} type="button" className="st-toggle stm-btn" disabled={busy} onClick={toggle} aria-haspopup="listbox" aria-expanded={open} title="Clic para cambiar el estado">{pill}</button>
      {err && <span className="small" style={{ color: 'var(--bad)', display: 'block' }}>{err}</span>}
      {open && (
        <div className="stm-menu" style={{ left: pos.x, top: pos.y }} role="listbox">
          <small>Cambiar estado</small>
          {options.map((o) => (
            <button key={String(o.value)} type="button" role="option" aria-selected={o.value === v} disabled={o.disabled && o.value !== v} className={'stm-it' + (o.value === v ? ' on' : '') + (o.disabled ? ' dis' : '') + (o.resume ? ' resume' : '')} onClick={() => pick(o)}>
              <i style={{ background: COLOR[o.tone] }} /><span>{o.label}{o.hint && <em>{o.hint}</em>}</span>{o.value === v && <b>✓</b>}
            </button>
          ))}
        </div>
      )}
      {ask && (
        <div className="stm-ov" onMouseDown={(e) => e.stopPropagation()} onClick={() => setAsk(null)}>
          <form className="stm-box" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); pick(ask, { statusReason: reason.trim(), ...(ask.ask === 'reasonDate' ? { statusUntil: until || null } : {}) }); }}>
            <h3>{ask.value === 'blocked' ? 'Bloquear paciente' : 'Poner en pausa'}</h3>
            <label className="f">{ask.value === 'blocked' ? 'Motivo del bloqueo *' : 'Motivo de la pausa *'}</label>
            <textarea className="input" rows={3} autoFocus required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={ask.value === 'blocked' ? 'Ej. Deuda pendiente de el recibo de pago…' : 'Ej. Viajará un mes y retomará sus sesiones'} />
            {ask.ask === 'reasonDate' && <><label className="f" style={{ marginTop: 8 }}>Fecha estimada de regreso (opcional)</label><input type="date" className="input" value={until} onChange={(e) => setUntil(e.target.value)} /></>}
            <p className="small muted" style={{ margin: '8px 0 0' }}>{ask.value === 'blocked' ? 'Solo el administrador puede desbloquearlo.' : 'Volverá a «En tratamiento» cuando se le programe una cita nueva.'}</p>
            {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 14 }}><button type="button" className="btn" onClick={() => setAsk(null)}>Cancelar</button><button className="btn primary" disabled={busy || reason.trim().length < 3}>Guardar</button></div>
          </form>
        </div>
      )}
    </span>
  );
}
