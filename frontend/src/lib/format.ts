export const fmtDate = (d?: string | Date | null) => {
  if (!d) return '—';
  const s = typeof d === 'string' ? d : d.toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, dd] = s.split('-'); return `${dd}/${m}/${y}`; }
  return new Date(s).toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
export const fmtTime = (d?: string | Date | null) => d ? new Date(d).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtDateTime = (d?: string | Date | null) => d ? `${fmtDate(new Date(d))} ${fmtTime(d)}` : '—';
import { formatMoney } from './currency';
/** Importe en la moneda configurada de la empresa (ej. "Bs. 150,00") */
export const money = (n?: number | string | null) => formatMoney(n);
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
  patient: { active: 'Activo', in_treatment: 'En tratamiento', paused: 'En pausa', inactive: 'Inactivo', blocked: 'Bloqueado' },
  treatment: { active: 'Activo', in_progress: 'En progreso', suspended: 'Suspendido', finished: 'Finalizado', cancelled: 'Anulado' },
  appointment: { scheduled: 'Programada', confirmed: 'Confirmada', attended: 'Asistió', no_show: 'No asistió', cancelled: 'Cancelada' },
  consent: { pending: 'Pendiente', signed: 'Firmado', revoked: 'Revocado' },
  sale: { pending: 'Pendiente', partial: 'Pago parcial', paid: 'Pagada', cancelled: 'Anulada' },
  method: { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia', qr: 'QR', other: 'Otro' },
  ptype: { advance: 'Anticipo', partial: 'Pago parcial', full: 'Pago total' },
  stage: { before: 'Antes', during: 'Durante', after: 'Después' },
  assessment: { initial: 'Inicial', periodic: 'Periódica', final: 'Final' },
  gender: { F: 'Femenino', M: 'Masculino', O: 'Otro' },
  action: { login: 'Inicio de sesión', logout: 'Cierre de sesión', login_failed: 'Intento fallido', create: 'Creación', update: 'Modificación', delete: 'Eliminación', view: 'Consulta' },
  move: { in: 'Entrada', out: 'Salida', adjust: 'Ajuste' },
};
/** Formas de pago que se pueden elegir hoy (los demás valores solo existen en registros antiguos) */
export const payOpts = () => [{ value: 'cash', label: 'Efectivo' }, { value: 'qr', label: 'QR' }];
export const opts = (k: keyof typeof L) => Object.entries(L[k]).map(([value, label]) => ({ value, label }));

export const TONE: Record<string, string> = {
  active: 'ok', in_treatment: 'info', paused: 'warn', blocked: 'bad', followup: 'info', inactive: 'mute', discharged: 'mute', in_progress: 'info', suspended: 'warn', finished: 'mute',
  scheduled: 'info', confirmed: 'ok', attended: 'ok', no_show: 'bad', cancelled: 'mute',
  pending: 'warn', signed: 'ok', revoked: 'bad', partial: 'warn', paid: 'ok',
};

/** Nombre del servicio de una cita: si lleva varios tratamientos, «A + B» */
export const apptSvc = (a: any, empty = 'Cita general'): string => (a?.services?.length > 1 ? a.services.map((x: any) => x.name).join(' + ') : a?.treatment?.name) || empty;

/** Consumo parcial (crema, aceite, gel, envases): en la sesión solo se marca. Por unidad (parche, ampolla, aguja): se indica cuántas. Si el producto no lo indica, se deduce de la unidad. */
export const isPartial = (p?: { usageMode?: string | null; unit?: string | null } | null) =>
  !!p && (p.usageMode ? p.usageMode === 'partial' : /^(ml|l|lt|lts|litros?|cc|g|gr|grs|gramos?|kg|mg|oz|onzas?|frascos?|envases?|potes?|tubos?|botellas?|botes?|galones?)\.?$/i.test(String(p.unit ?? '').trim()));

/** ¿El texto de alergias indica alguna alergia real? («Ninguna», «Sin alergias conocidas», vacío… no cuentan) */
export const hasAllergy = (t?: string | null) => !!String(t ?? '').trim() && !/^(ninguna?|ningun[ao]s?)( conocid[ao]s?)?\.?$|^(no|no tiene|sin alergias?( conocidas?)?|n\/?a|-+)\.?$/i.test(String(t).trim());
