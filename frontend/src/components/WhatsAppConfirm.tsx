'use client';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui';
import { apptSvc } from '@/lib/format';
import { loadCfg, type WaCfg } from '@/components/WhatsAppButton';
import { DEFAULT_CONFIRM_TEMPLATE, apptWhen, fillTemplate, launchWhatsApp, waNumber } from '@/lib/whatsapp';

/** Después de crear una cita: avisa el éxito y ofrece enviar la confirmación al paciente por WhatsApp (un clic; el personal pulsa Enviar). */
export function WhatsAppConfirm({ appt, onClose }: { appt: any; onClose: () => void }) {
  const [cfg, setCfg] = useState<WaCfg | null>(null); const [text, setText] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const num = waNumber(appt?.patient?.phone);
  useEffect(() => {
    loadCfg().then((c) => {
      setCfg(c);
      setText(fillTemplate(c.confirmTemplate || DEFAULT_CONFIRM_TEMPLATE, {
        firstName: appt.patient?.firstName, lastName: appt.patient?.lastName, empresa: c.name, servicio: apptSvc(appt),
        fisioterapeuta: appt.physiotherapist?.fullName, ...apptWhen(appt.startsAt),
      }));
    }).catch(() => setCfg({ name: '', whatsapp: null, countryCode: '591', template: null }));
  }, [appt]);
  async function send() {
    setBusy(true); setMsg('');
    const r = await launchWhatsApp(num, text); setBusy(false);
    if (r === 'desktop') onClose();
    else if (r === 'web') setMsg('Se abrió WhatsApp Web con el mensaje escrito. Pulsa Enviar en WhatsApp. (La primera vez escanea el QR con el número de la empresa.)');
    else setMsg('El navegador bloqueó la ventana. Permite ventanas emergentes para este sitio e inténtalo de nuevo.');
  }
  const who = `${appt.patient?.firstName ?? ''} ${appt.patient?.lastName ?? ''}`.trim();
  return (
    <Modal title="Cita registrada" onClose={onClose}>
      <p className="okmsg" style={{ marginTop: 0 }}>✔ La cita de <b>{who}</b> quedó agendada: {apptWhen(appt.startsAt).fecha}, {apptWhen(appt.startsAt).hora}.</p>
      {!num ? <p className="muted">El paciente no tiene un teléfono válido registrado, así que no se puede enviar la confirmación por WhatsApp. Puedes agregarlo en su ficha.</p> : !cfg ? <p className="muted">Preparando mensaje…</p> : (
        <>
          <label className="f">Mensaje de confirmación para WhatsApp (puedes editarlo antes de enviar)</label>
          <textarea className="input" rows={13} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="small muted">Se abre WhatsApp con el chat de {who} y este mensaje ya escrito; solo falta pulsar Enviar. El texto base se configura en «Mensajes de WhatsApp».</p>
          {msg && <p className="small" style={{ color: 'var(--warn)' }}>{msg}</p>}
        </>
      )}
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button type="button" className="btn" onClick={onClose}>Ahora no</button>
        {num && cfg && <button type="button" className="btn primary" disabled={busy} onClick={send}>{busy ? 'Abriendo WhatsApp…' : 'Enviar confirmación por WhatsApp'}</button>}
      </div>
    </Modal>
  );
}
