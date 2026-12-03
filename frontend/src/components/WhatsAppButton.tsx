'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { DEFAULT_REMINDER_TEMPLATE, DEFAULT_WA_TEMPLATE, apptWhen, fillTemplate, waDesktopUrl, waNumber, waWebUrl } from '@/lib/whatsapp';

export type WaCfg = { name: string; whatsapp: string | null; countryCode: string; template: string | null; reminderTemplate?: string | null; confirmTemplate?: string | null };
type Cfg = WaCfg;
let cache: Promise<Cfg> | null = null;
let loaded: Cfg | null = null;
export const loadCfg = () => (cache ??= api<Cfg>('/company/whatsapp').then((c) => (loaded = c)).catch((e) => { cache = null; throw e; }));
/** Se invalida al guardar la pantalla Empresa */
export const resetWhatsAppCache = () => { cache = null; loaded = null; };

const WaIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 004.74 1.21c5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm0 18.15c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 01-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23 4.54 0 8.23 3.69 8.23 8.23s-3.7 8.24-8.23 8.24zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07s.88 2.4 1 2.56c.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.29z" />
  </svg>
);

/**
 * Un clic abre el chat individual con el paciente (WhatsApp Desktop si está instalado; si no, WhatsApp Web).
 * Nunca envía nada: el mensaje queda escrito ("Hola!!! Nombre ") y el personal lo completa y lo envía a mano.
 */
export function WhatsAppButton({ phone, firstName, lastName, appointment, message }: { phone?: string | null; firstName?: string; lastName?: string; appointment?: { startsAt: string; service?: string | null }; /** texto propio (p. ej. recordatorio de pago); si no se indica, usa la plantilla */ message?: string }) {
  const [notice, setNotice] = useState<{ msg: string; web?: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => { loadCfg().catch(() => {}); return () => clearTimeout(timer.current); }, []); // precarga la plantilla
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), 9000); return () => clearTimeout(t); }, [notice]);

  if (!phone || !String(phone).replace(/\D/g, '')) return null;
  const name = `${firstName ?? ''} ${lastName ?? ''}`.trim();

  function open(e: React.MouseEvent) {
    e.stopPropagation();
    const cfg = loaded;
    const num = waNumber(phone);
    if (!num) { setNotice({ msg: `El teléfono «${phone}» no parece un número válido para WhatsApp.` }); return; }
    const text = message ? message : appointment
      ? fillTemplate(cfg?.reminderTemplate || DEFAULT_REMINDER_TEMPLATE, { firstName, lastName, empresa: cfg?.name, servicio: appointment.service || 'Cita general', ...apptWhen(appointment.startsAt) })
      : fillTemplate(cfg?.template || DEFAULT_WA_TEMPLATE, { firstName, lastName, empresa: cfg?.name });
    const web = waWebUrl(num, text);

    // 1) Intenta WhatsApp Desktop. Si está instalado, el navegador cede el foco a la aplicación.
    let handedOff = false;
    const mark = () => { handedOff = true; };
    window.addEventListener('blur', mark);
    document.addEventListener('visibilitychange', mark);
    window.location.href = waDesktopUrl(num, text);

    // 2) Si el foco no cambió, WhatsApp Desktop no respondió: se abre WhatsApp Web (1.ª vez: escanear el QR).
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      window.removeEventListener('blur', mark);
      document.removeEventListener('visibilitychange', mark);
      if (handedOff) return;
      const w = window.open(web, '_blank');
      if (w) { try { w.opener = null; } catch {} }
      setNotice(w
        ? { msg: 'WhatsApp Desktop no respondió: se abrió WhatsApp Web. La primera vez escanea el código QR con el número de la empresa.' }
        : { msg: 'WhatsApp Desktop no respondió.', web });
    }, 2200);
  }

  return (
    <>
      <button type="button" className="wa-btn" title={`WhatsApp a ${name || phone}`} aria-label={`Abrir WhatsApp con ${name || phone}`} onClick={open}><WaIcon /></button>
      {notice && (
        <div className="wa-toast" role="status" onClick={(e) => e.stopPropagation()}>
          <span>{notice.msg}</span>
          {notice.web && <a href={notice.web} target="_blank" rel="noopener noreferrer" onClick={() => setNotice(null)}>Abrir WhatsApp Web</a>}
          <button type="button" aria-label="Cerrar" onClick={() => setNotice(null)}>×</button>
        </div>
      )}
    </>
  );
}
