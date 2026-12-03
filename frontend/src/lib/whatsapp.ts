export const DEFAULT_CONFIRM_TEMPLATE = `Hola, gracias por su preferencia. Le informamos que su reserva fue realizada de manera exitosa!

Nombre: {nombre_completo}

Servicio: {servicio}
Fecha: {fecha}
Hora: {hora}

La esperamos en {empresa}.

Recomendaciones:
• Confirme su reserva 2 horas antes de su visita.
• Tener en cuenta, 10 min. tarde perderá su reserva y se le atenderá por orden de llegada.`;
export const DEFAULT_WA_TEMPLATE = 'Hola!!! {nombre} ';
export const DEFAULT_REMINDER_TEMPLATE = `🧖‍♀️ *RECORDATORIO DE RESERVA* 🕒📅

*Nombre:* {nombre_completo}
*Servicio:* {servicio}
*Fecha:* {fecha}
*Hora:* {hora}

✨ ¡Gracias por elegirnos!
Te esperamos con gusto en {empresa}.`;

/** Número listo para WhatsApp: E.164 sin "+" ('' si no es válido). */
export { whatsappDigits as waNumber } from './phone';

/** Reemplaza {nombre} {apellido} {nombre_completo} {empresa} en la plantilla. */
export function fillTemplate(tpl: string, v: { firstName?: string; lastName?: string; empresa?: string; servicio?: string; fecha?: string; hora?: string; fisioterapeuta?: string }) {
  const first = (v.firstName ?? '').trim().split(/\s+/)[0] || '';
  return tpl
    .replace(/\{nombre_completo\}/gi, `${v.firstName ?? ''} ${v.lastName ?? ''}`.trim())
    .replace(/\{nombre\}/gi, first)
    .replace(/\{apellido\}/gi, (v.lastName ?? '').trim())
    .replace(/\{empresa\}/gi, v.empresa ?? '')
    .replace(/\{servicio\}/gi, v.servicio ?? '')
    .replace(/\{fecha\}/gi, v.fecha ?? '')
    .replace(/\{hora\}/gi, v.hora ?? '')
    .replace(/\{fisioterapeuta\}/gi, v.fisioterapeuta ?? '');
}

export const waDesktopUrl = (num: string, text: string) => `whatsapp://send?phone=${num}&text=${encodeURIComponent(text)}`;
/** WhatsApp Web abre directo el chat (la primera vez pide escanear el QR; luego conserva la sesión). */
export const waWebUrl = (num: string, text: string) => `https://web.whatsapp.com/send?phone=${num}&text=${encodeURIComponent(text)}`;

/** Fecha y hora legibles de una cita: "martes, 3 de noviembre de 2026" / "09:00 AM" */
export function apptWhen(startsAt: string) {
  const d = new Date(startsAt);
  const f = d.toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const h = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  return { fecha: f.charAt(0).toUpperCase() + f.slice(1), hora: h };
}

/** Abre el chat con el mensaje escrito: WhatsApp Desktop y, si no responde, WhatsApp Web. Nunca envía solo. */
export function launchWhatsApp(num: string, text: string): Promise<'desktop' | 'web' | 'blocked'> {
  return new Promise((resolve) => {
    let handedOff = false; const mark = () => { handedOff = true; };
    window.addEventListener('blur', mark); document.addEventListener('visibilitychange', mark);
    window.location.href = waDesktopUrl(num, text);
    setTimeout(() => {
      window.removeEventListener('blur', mark); document.removeEventListener('visibilitychange', mark);
      if (handedOff) return resolve('desktop');
      const w = window.open(waWebUrl(num, text), '_blank');
      if (w) { try { w.opener = null; } catch {} }
      resolve(w ? 'web' : 'blocked');
    }, 2200);
  });
}
