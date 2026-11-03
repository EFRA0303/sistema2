export const fmtDate = (d?: string | Date | null) => {
  if (!d) return '—';
  const s = typeof d === 'string' ? d : d.toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, dd] = s.split('-'); return `${dd}/${m}/${y}`; }
  return new Date(s).toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
export const fmtTime = (d?: string | Date | null) => d ? new Date(d).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtDateTime = (d?: string | Date | null) => d ? `${fmtDate(new Date(d))} ${fmtTime(d)}` : '—';
export const money = (n?: number | string | null) => `Bs ${Number(n ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const todayStr = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
export const toLocalInput = (d?: string | Date | null) => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
export const age = (birth?: string | null) => {
  if (!birth) return null;
  const b = new Date(birth + 'T00:00:00'), n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
  return a;
};

export const L: Record<string, Record<string, string>> = {
  patient: { active: 'Activo', followup: 'En seguimiento', inactive: 'Inactivo', discharged: 'De alta' },
  treatment: { active: 'Activo', in_progress: 'En progreso', suspended: 'Suspendido', finished: 'Finalizado' },
  appointment: { scheduled: 'Programada', confirmed: 'Confirmada', attended: 'Asistió', no_show: 'No asistió', cancelled: 'Cancelada' },
  consent: { pending: 'Pendiente', signed: 'Firmado', revoked: 'Revocado' },
  sale: { pending: 'Pendiente', partial: 'Pago parcial', paid: 'Pagada', cancelled: 'Anulada' },
  method: { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia', qr: 'QR', other: 'Otro' },
  ptype: { advance: 'Anticipo', partial: 'Pago parcial', full: 'Pago total' },
  stage: { before: 'Antes', during: 'Durante', after: 'Después' },
  assessment: { initial: 'Inicial', periodic: 'Periódica' },
  gender: { F: 'Femenino', M: 'Masculino', O: 'Otro' },
  action: { login: 'Inicio de sesión', logout: 'Cierre de sesión', login_failed: 'Intento fallido', create: 'Creación', update: 'Modificación', delete: 'Eliminación', view: 'Consulta' },
  move: { in: 'Entrada', out: 'Salida', adjust: 'Ajuste' },
};
export const opts = (k: keyof typeof L) => Object.entries(L[k]).map(([value, label]) => ({ value, label }));

export const TONE: Record<string, string> = {
  active: 'ok', followup: 'info', inactive: 'mute', discharged: 'mute', in_progress: 'info', suspended: 'warn', finished: 'mute',
  scheduled: 'info', confirmed: 'ok', attended: 'ok', no_show: 'bad', cancelled: 'mute',
  pending: 'warn', signed: 'ok', revoked: 'bad', partial: 'warn', paid: 'ok',
};
