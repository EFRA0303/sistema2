'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Err } from '@/components/ui';
import { PhoneInput } from '@/components/Phone';
import { isValidE164, normalizeLegacy } from '@/lib/phone';
import { resetWhatsAppCache } from '@/components/WhatsAppButton';
import { DEFAULT_WA_TEMPLATE, DEFAULT_REMINDER_TEMPLATE, DEFAULT_CONFIRM_TEMPLATE } from '@/lib/whatsapp';
import { useCompany } from '@/lib/company';

type F = { whatsapp: string; whatsappTemplate: string; reminderTemplate: string; confirmTemplate: string };

/** Configuración exclusiva de los mensajes de WhatsApp con pacientes. */
export default function WhatsAppPage() {
  const { can } = useAuth(); const { refresh } = useCompany();
  const canEdit = can('company', 'edit');
  const [f, setF] = useState<F | null>(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const load = (c: any) => setF({ whatsapp: normalizeLegacy(c.whatsapp) ?? '', whatsappTemplate: c.whatsappTemplate ?? '', reminderTemplate: c.reminderTemplate ?? '', confirmTemplate: c.confirmTemplate ?? '' });
  useEffect(() => { api('/company').then(load).catch((e) => setErr(e.message)); }, []);
  if (!can('company')) return <div className="empty">Su rol no tiene acceso a esta sección.</div>;
  if (!f) return <div className="empty">{err || 'Cargando…'}</div>;
  const set = (k: keyof F, v: string) => setF({ ...f, [k]: v });

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(''); setMsg('');
    try {
      if (f!.whatsapp && !isValidE164(f!.whatsapp)) throw new Error('WhatsApp de la empresa: el número es inválido o está incompleto para el país elegido.');
      const c = await api('/company', { method: 'PUT', body: f });
      load(c); resetWhatsAppCache(); await refresh(); setMsg('Mensajes guardados. Se aplican de inmediato en Pacientes y en la Agenda.');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={save} className="stack">
      <div className="page-head">
        <div><h1>Mensajes de WhatsApp</h1><p>Texto de los mensajes que el personal envía a los pacientes.</p></div>
        {canEdit && <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>}
      </div>
      <Err msg={err} />{msg && <div className="okmsg">{msg}</div>}
      <div className="card">
        <p className="muted" style={{ margin: '0 0 12px' }}>En <b>Pacientes</b>, el icono de WhatsApp junto al teléfono abre, con un clic, el chat con ese paciente (WhatsApp Desktop; si no está instalado, WhatsApp Web). No envía nada: el mensaje queda escrito y el personal lo completa y lo envía a mano.</p>
        <div className="form">
          <div className="full">
            <label className="f">WhatsApp de la empresa</label>
            <PhoneInput value={f.whatsapp} disabled={!canEdit} onChange={(v) => set('whatsapp', v)} />
          </div>
          <div className="full">
            <label className="f">Mensaje predeterminado (Pacientes)</label>
            <textarea className="input" rows={4} maxLength={1000} value={f.whatsappTemplate} disabled={!canEdit} onChange={(e) => set('whatsappTemplate', e.target.value)} placeholder={DEFAULT_WA_TEMPLATE} />
            <span className="muted small">Variables: {'{nombre}'} {'{apellido}'} {'{nombre_completo}'} {'{empresa}'}. Si lo dejas vacío se usa «Hola!!! {'{nombre}'} ».</span>
          </div>
          <div className="full">
            <label className="f">Confirmación de reserva (se ofrece enviar al crear una cita)</label>
            <textarea className="input" rows={11} maxLength={1500} value={f.confirmTemplate} disabled={!canEdit} onChange={(e) => set('confirmTemplate', e.target.value)} placeholder={DEFAULT_CONFIRM_TEMPLATE} />
            <span className="muted small">Variables: {'{nombre}'} {'{nombre_completo}'} {'{servicio}'} {'{fecha}'} {'{hora}'} {'{fisioterapeuta}'} {'{empresa}'}. Si lo dejas vacío se usa el modelo por defecto.</span>
          </div>
          <div className="full">
            <label className="f">Recordatorio de reserva (botón de WhatsApp en la Agenda)</label>
            <textarea className="input" rows={9} maxLength={1500} value={f.reminderTemplate} disabled={!canEdit} onChange={(e) => set('reminderTemplate', e.target.value)} placeholder={DEFAULT_REMINDER_TEMPLATE} />
            <span className="muted small">Variables: {'{nombre}'} {'{nombre_completo}'} {'{servicio}'} {'{fecha}'} {'{hora}'} {'{empresa}'}. Usa *texto* para negrita. Si lo dejas vacío se usa el modelo por defecto.</span>
          </div>
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>⚠ El mensaje sale desde la cuenta iniciada en WhatsApp Desktop o WhatsApp Web de ese computador. La primera vez en WhatsApp Web hay que escanear el código QR con el número oficial de la empresa; después WhatsApp conserva la sesión.</p>
      </div>
    </form>
  );
}
