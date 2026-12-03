'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { assetUrl, useCompany } from '@/lib/company';
import { loadLogo, receiptPdf, receiptPng, saveBlob } from '@/lib/receipt';
import { drawPaymentReceipt } from '@/lib/paymentReceipt';
import { purchaseIds } from '@/lib/purchaseIds';
import { launchWhatsApp, waNumber } from '@/lib/whatsapp';

const Svg = ({ children, size = 22 }: { children: React.ReactNode; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const IcDoc = () => <Svg size={30}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></Svg>;
const IcUser = () => <Svg><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></Svg>;
const IcPhone = () => <Svg><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></Svg>;
const IcWa = () => <Svg><path d="M3 21l1.6-4.6A8.5 8.5 0 1 1 8 19.5z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .7a3 3 0 0 1-1.7-1.7l.7-1-1-2z" /></Svg>;
const IcImg = () => <Svg><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.7" /><path d="M21 16l-5-5-8 8" /></Svg>;
const IcPdf = () => <Svg><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M12 11v6M9.5 14.5 12 17l2.5-2.5" /></Svg>;
const IcPrint = () => <Svg><path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><rect x="7" y="14" width="10" height="7" rx="1" /></Svg>;
const IcHist = () => <Svg><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Svg>;
const IcOk = () => <Svg size={26}><path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="2.4" /></Svg>;

/** Recibo de pago: vista previa del comprobante (con pagos anteriores, productos y saldo), WhatsApp, imagen, PDF e impresión. */
export function ReceiptPreview({ id, fresh, onClose }: { id: string; fresh?: boolean; onClose: () => void }) {
  const { identity } = useCompany() as any;
  const [d, setD] = useState<any>(); const [src, setSrc] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(''); const [note, setNote] = useState('');
  const cv = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const r = await api(`/sales/meta/receipts/${id}`);
        const q = await api('/patient-treatments', { query: { patientId: r.patient.id, limit: 500 } }).catch(() => ({ data: [] }));
        const ids = new Map<string, string>([...purchaseIds(q.data ?? []).byNote].map(([k, v]) => [k, v.id]));
        const logo = await loadLogo(identity?.hasLogo ? assetUrl('logo', identity.assetsVersion) : null);
        try { await (document as any).fonts?.ready; } catch { /* sin API de fuentes */ }
        const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || '#0f8f83';
        const canvas = drawPaymentReceipt(r, { logo, brand, ids, pts: q.data ?? [] });
        if (off) return; cv.current = canvas; setD(r); setSrc(canvas.toDataURL('image/png'));
      } catch (e: any) { if (!off) setErr(e.message || 'No se pudo generar el comprobante'); }
    })();
    return () => { off = true; };
  }, [id, identity]);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);

  const name = d ? `Recibo-${String(d.number).replace(/[^\w-]+/g, '')}-${`${d.patient?.firstName ?? ''} ${d.patient?.lastName ?? ''}`.replace(/[^\p{L}\p{N}]+/gu, '_')}` : 'recibo';
  const num = d?.patient?.phone ? waNumber(d.patient.phone) : '';

  async function run(kind: 'png' | 'pdf' | 'wa' | 'print') {
    if (!cv.current || !d) return; setBusy(kind); setErr(''); setNote('');
    try {
      if (kind === 'pdf') return saveBlob(await receiptPdf(cv.current), `${name}.pdf`);
      const pngP = receiptPng(cv.current);
      if (kind === 'png') return saveBlob(await pngP, `${name}.png`);
      if (kind === 'print') {
        const w = window.open('', '_blank'); if (!w) return setErr('El navegador bloqueó la ventana de impresión. Permita las ventanas emergentes.');
        w.document.write(`<!doctype html><title>${name}</title><style>@page{margin:10mm}body{margin:0;text-align:center}img{width:100%;max-width:520px}</style><img src="${src}" onload="setTimeout(()=>{print()},200)">`); w.document.close(); return;
      }
      // WhatsApp: en celulares se comparte la imagen directo; en computadora la imagen se copia al portapapeles y se abre el chat del paciente → solo hay que pegar (Ctrl+V) y enviar
      const text = '';   // el chat se abre vacío, listo para escribir
      const png = await pngP;
      const file = new File([png], `${name}.png`, { type: 'image/png' });
      const canShare = !!(navigator as any).canShare && (navigator as any).canShare({ files: [file] });
      if (canShare && /Android|iPhone|iPad/i.test(navigator.userAgent)) { await (navigator as any).share({ files: [file], text }); return; }
      if (!num) return setErr('El paciente no tiene un número de WhatsApp válido. Descargue la imagen y envíela manualmente.');
      let copied = false;
      try { await (navigator.clipboard as any).write([new ClipboardItem({ 'image/png': png })]); copied = true; } catch { saveBlob(png, `${name}.png`); }
      const how = await launchWhatsApp(num, text);
      setNote(how === 'blocked' ? 'El navegador bloqueó WhatsApp. Permita las ventanas emergentes e intente de nuevo.'
        : copied ? 'Chat abierto. Si desea enviar el comprobante, la imagen ya está copiada: presione Ctrl+V en el chat.' : 'No se pudo copiar la imagen: se descargó. Adjúntela en el chat de WhatsApp.');
    } catch (e: any) { if (e?.name !== 'AbortError') setErr(e.message || 'No se pudo completar la acción'); } finally { setBusy(''); }
  }

  return (
    <div className="overlay" style={{ zIndex: 80 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide pr-modal" role="dialog" aria-label="Recibo de pago">
        <div className="pr-head">
          <span className="pr-ok"><IcOk /></span>
          <div><h2>{fresh ? 'Cobro registrado' : 'Recibo de pago'}</h2><p>{fresh ? 'El recibo está listo para descargar o compartir.' : 'Puede descargarlo, imprimirlo o volver a compartirlo con el paciente.'}</p></div>
          <button className="btn sm pr-x" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <div className="pr-body">
          <div className="pr-paper">{src ? <img src={src} alt="Recibo de pago" /> : <div className="pr-load">{err || 'Generando comprobante…'}</div>}</div>
          <div className="pr-side">
            <div className="pr-title"><IcDoc /><div><h3>Tu recibo</h3><p>Revisa los datos antes de compartirlo con el paciente.</p></div></div>
            <div className="pr-pt">
              <div><IcUser /><b>{d ? `${d.patient.firstName} ${d.patient.lastName}` : '…'}</b></div>
              <div><IcPhone /><b>{d?.patient?.phone ? `+${num || String(d.patient.phone).replace(/\D/g, '')}` : 'Sin teléfono'}</b></div>
              <small>{d?.patient?.phone ? 'Número registrado del paciente' : 'Registre un teléfono en la ficha del paciente para enviar por WhatsApp'}</small>
            </div>
            <button className="pr-btn wa" disabled={!d || !!busy} onClick={() => run('wa')}><IcWa />Compartir por WhatsApp</button>
            <button className="pr-btn" disabled={!d || !!busy} onClick={() => run('png')}><IcImg />Descargar imagen</button>
            <button className="pr-btn" disabled={!d || !!busy} onClick={() => run('pdf')}><IcPdf />Descargar PDF</button>
            <button className="pr-link" disabled={!d || !!busy} onClick={() => run('print')}><IcPrint />Imprimir recibo</button>
            {err && d && <div className="pr-err" role="alert">{err}</div>}
            {note && <div className="pr-note" role="status">{note}</div>}
            <div className="pr-info"><IcHist />Queda disponible en Pagos del paciente.</div>
            <div className="pr-foot"><button className="btn" onClick={onClose}>Cerrar</button></div>
          </div>
        </div>
      </div>
    </div>
  );
}
