'use client';
import Link from 'next/link';
import { AppointmentActions } from './AppointmentActions';
import { Pill } from './ui';
import { useAuth } from '@/lib/auth';
import { useUnclosed } from '@/lib/unclosed';
import { L, apptSvc, fmtDate, fmtTime } from '@/lib/format';

const ago = (h: number) => (h < 24 ? `hace ${Math.max(1, Math.floor(h))} h` : `hace ${Math.floor(h / 24)} día(s)`);

/** Aviso corto: «N citas por cerrar» (aparece 1 hora después de que termina la cita). */
export function UnclosedBanner({ onOpen }: { onOpen?: () => void }) {
  const { can, user } = useAuth(); const { rows } = useUnclosed();
  if (!rows.length) return null;
  const mine = !!user?.physiotherapistId && !can('absences', 'create');
  const by: Record<string, number> = {}; rows.forEach((r) => { const n = r.physiotherapist?.fullName ?? '—'; by[n] = (by[n] ?? 0) + 1; });
  const old = rows.filter((r) => r.lateHours >= 24).length;
  return (
    <div className={'unclosed-banner' + (old ? ' hot' : '')} role="status">
      <span>⏰ {mine ? <>Tiene <b>{rows.length}</b> cita(s) suyas por cerrar: registre si el paciente <b>asistió</b> o <b>no asistió</b>.</>
        : <><b>{rows.length}</b> cita(s) sin cerrar{!mine && Object.keys(by).length > 0 && <> · {Object.entries(by).map(([n, c]) => `${n} (${c})`).join(', ')}</>}{old > 0 && <> · <b>{old}</b> con más de 1 día: verificar qué ocurrió</>}</>}</span>
      {onOpen ? <button className="btn sm" onClick={onOpen}>Cerrar citas</button> : <Link className="btn sm" href="/appointments?tab=unclosed">Cerrar citas</Link>}
    </div>
  );
}

/** Citas ya terminadas que nadie cerró. El fisioterapeuta las cierra; si pasa más de un día, el administrador verifica. */
export function Unclosed() {
  const { can, user } = useAuth(); const { rows, reload } = useUnclosed();
  const staff = can('absences', 'create'); const mine = !!user?.physiotherapistId && !staff;
  return (
    <div className="card">
      <div style={{ marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>Citas por cerrar</h3>
        <div className="small muted">
          {mine ? 'Citas suyas que ya terminaron y siguen sin cerrar. Registre la sesión si el paciente asistió, o márquelo como «No asistió».'
            : 'Se muestran en tiempo real las citas que terminaron hace más de 1 hora y siguen sin cerrarse. La fisioterapeuta debe cerrarlas; si pasa más de un día, verifique qué ocurrió.'}
        </div>
      </div>
      {!rows.length ? <div className="okmsg">✔ No hay citas por cerrar. Todo al día.</div> : (
        <div className="table-wrap"><table className="t"><thead><tr><th>Cita</th><th>Paciente</th><th>Servicio</th>{!mine && <th>Fisioterapeuta</th>}<th>Estado</th><th></th></tr></thead><tbody>
          {rows.map((a) => (
            <tr key={a.id} className={a.lateHours >= 24 ? 'late-hot' : ''}>
              <td className="nowrap">{fmtDate(a.startsAt)} {fmtTime(a.startsAt)}–{fmtTime(a.endsAt)}<div className="small muted">terminó {ago(a.lateHours)}</div></td>
              <td><Link href={`/patients/${a.patientId}`}>{a.patient?.firstName} {a.patient?.lastName}</Link></td>
              <td>{apptSvc(a, '—')}</td>
              {!mine && <td>{a.physiotherapist?.fullName}</td>}
              <td><Pill value="warn" label="Por cerrar" /><div className="small muted">{L.appointment[a.status]}</div>{a.lateHours >= 24 && <div className="small" style={{ color: 'var(--bad)' }}>Verificar qué ocurrió</div>}</td>
              <td className="right"><div className="row wrap" style={{ justifyContent: 'flex-end', gap: 4 }}><AppointmentActions row={a} reload={reload} /></div></td>
            </tr>
          ))}
        </tbody></table></div>
      )}
    </div>
  );
}
