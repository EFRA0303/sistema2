'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { L, fmtDate, fmtDateTime, money } from '@/lib/format';
import { purchaseIds } from '@/lib/purchaseIds';
import { Icon } from '@/components/Icon';
import { Pill } from '../ui';
import { ReceiptPreview } from './ReceiptPreview';
import { assetUrl, useCompany } from '@/lib/company';
import { loadLogo } from '@/lib/receipt';
import { drawPaymentReceipt } from '@/lib/paymentReceipt';

const sesTxt = (s: any) => (s ? `Sesión ${s.number ?? '—'}${s.treatment ? ` · ${s.treatment}` : ''}` : '—');

async function printReceipt(r: any, ids: Map<string, string>, pts: any[], identity: any) {
  const w = window.open('', '_blank'); if (!w) return alert('El navegador bloqueó la ventana de impresión. Permita las ventanas emergentes.');
  try {
    const logo = await loadLogo(identity?.hasLogo ? assetUrl('logo', identity.assetsVersion) : null);
    try { await (document as any).fonts?.ready; } catch { /* sin API de fuentes */ }
    const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || '#0f8f83';
    const src = drawPaymentReceipt(r, { logo, brand, ids, pts }).toDataURL('image/png');
    w.document.write(`<!doctype html><title>${r.number}</title><style>@page{margin:10mm}body{margin:0;text-align:center}img{width:100%;max-width:520px}</style><img src="${src}" onload="setTimeout(()=>{print()},200)">`); w.document.close();
  } catch { w.close(); }
}

/** Recibo de pago (mismo diseño del recibo de compra): paquete adquirido y resumen a esa fecha, conceptos de este cobro e historial de pagos */
export function ReceiptDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { identity } = useCompany() as any; const [prev, setPrev] = useState(false);
  const [r, setR] = useState<any>(); const [err, setErr] = useState(''); const [ids, setIds] = useState<Map<string, string>>(new Map()); const [pts, setPts] = useState<any[]>([]);
  useEffect(() => {
    api(`/sales/meta/receipts/${id}`).then((x) => {
      setR(x);
      api('/patient-treatments', { query: { patientId: x.patient.id, limit: 500 } }).then((q) => { setPts(q.data ?? []); setIds(new Map([...purchaseIds(q.data ?? []).byNote].map(([k, v]) => [k, v.id]))); }).catch(() => {});
    }).catch((e) => setErr(e.message));
  }, [id]);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && !prev && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose, prev]);
  const ses = (k: number) => `${k} ${k === 1 ? 'sesión' : 'sesiones'}`;
  const pkgs: any[] = r?.packages ?? [];
  const st = pkgs.length ? (pkgs.every((p) => Number(p.balanceAtDate) <= 0) ? 'paid' : 'partial') : 'paid';
  return (
    <>
    {prev && <ReceiptPreview id={id} onClose={() => setPrev(false)} />}
    <div className="overlay" style={{ zIndex: 70 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide rp">
        {err ? <div className="err">{err}</div> : !r ? <div className="empty">Cargando…</div> : (
          <>
            <div className="rp-head">
              <div className="rp-title"><h2>Recibo de pago</h2><span className="rp-num">{r.number}</span></div>
              <div className="rp-head-r"><Pill value={st} label={st === 'paid' ? 'Pagado' : 'Pago parcial'} /><button className="btn sm rp-x" onClick={onClose} aria-label="Cerrar"><Icon name="close" size={18} /></button></div>
            </div>
            <div className="rp-meta">
              <span><small>Paciente</small> <b>{r.patient.firstName} {r.patient.lastName}</b></span>
              <span><small>Fecha del recibo</small> {fmtDateTime(r.paidAt)}</span>
              {r.session && <span><small>Sesión</small> {sesTxt(r.session)}</span>}
            </div>
            {pkgs.map((p) => {
              const rows = pts.filter((t) => t.saleNoteId === p.saleNoteId); const pk = rows.find((t) => t.package)?.package;
              const kind = pk ? (pk.custom ? 'Paquete personalizado' : 'Paquete del spa') : 'Tratamiento suelto'; const code = pk?.code ?? (rows.length === 1 ? rows[0].treatment?.code : null);
              const tot = rows.reduce((a, t) => a + Number(t.totalSessions || 0), 0);
              return (
                <div key={p.saleNoteId} className="rp-grid">
                  <section className="rp-card">
                    <h3>{pk ? 'Paquete adquirido' : 'Tratamiento adquirido'}</h3>
                    <div className="rp-pack">
                      <div className="rp-pname">{p.name}</div>
                      <div className="muted">{kind}{code ? ` · ${code}` : ''}{ids.get(p.saleNoteId) ? ` · ID ${ids.get(p.saleNoteId)}` : ''}</div>
                      {rows.length > 0 && <><div className="rp-inc"><b>Tratamientos incluidos</b><span className="rp-chip">{ses(tot)} en total</span></div>
                        <ul className="rp-list">{rows.map((t) => <li key={t.id}><span>{t.treatment?.name}</span><span>{ses(Number(t.totalSessions || 0))}</span></li>)}</ul></>}
                    </div>
                  </section>
                  <section className="rp-card">
                    <h3>Resumen del pago</h3>
                    <dl className="rp-sum">
                      <div className="tot"><dt>Total del paquete</dt><dd>{money(p.price)}</dd></div>
                      <div className="paid"><dt>Pagado a esta fecha</dt><dd>{money(p.paidToDate)}</dd></div>
                    </dl>
                    {Number(p.balanceAtDate) > 0 ? <div className="rp-bal"><span>Saldo pendiente</span><b>{money(p.balanceAtDate)}</b></div> : <div className="rp-bal ok rp-paidbig"><span>Pagado</span></div>}
                    {r.lines.some((l: any) => l.kind !== 'package') && (
                      <dl className="rp-sum rc-more">
                        {r.lines.filter((l: any) => l.kind !== 'package').map((l: any) => <div key={l.paymentId}><dt>{l.concept}</dt><dd>{money(l.amount)}</dd></div>)}
                        <div className="tot"><dt>Total cobrado en este recibo</dt><dd>{money(r.total)}</dd></div>
                      </dl>)}
                  </section>
                </div>
              );
            })}
            {pkgs.length === 0 && (
              <section className="rp-card">
                <h3>Detalle del cobro</h3>
                <ul className="rp-list rc-lines">{r.lines.map((l: any) => <li key={l.paymentId}><span>{l.concept}</span><b>{money(l.amount)}</b></li>)}</ul>
                <div className="rc-total"><span>Total cobrado</span><b>{money(r.total)}</b></div>
              </section>
            )}
            {pkgs.map((p) => (
              <section key={'h' + p.saleNoteId} className="rp-card">
                <h3>Pagos registrados{pkgs.length > 1 ? ` · ${p.name}` : ''}</h3>
                <div className="rp-scroll"><table className="t"><thead><tr><th>Pago</th><th>Fecha y hora</th><th>Método</th><th>Tipo</th><th>Sesión</th><th>Recibo</th><th className="right">Monto</th></tr></thead>
                  <tbody>{p.payments.map((x: any) => (
                    <tr key={x.n} className={x.current ? 'rc-cur' : 'rc-old'}>
                      <td><b>Pago {x.n}</b> <em className={'rc-tag' + (x.current ? ' cur' : '')}>{x.current ? 'Este recibo' : 'Historial'}</em></td>
                      <td>{fmtDateTime(x.paidAt)}</td><td>{L.method[x.method] ?? '—'}</td><td>{L.ptype[x.type] ?? '—'}</td><td>{sesTxt(x.session)}</td><td>{x.number ?? '—'}</td><td className="right">{money(x.amount)}</td>
                    </tr>))}</tbody></table></div>
              </section>
            ))}
            <div className="rp-foot"><button className="btn rp-print" onClick={() => setPrev(true)}><Icon name="printer" size={18} /> Imprimir recibo</button></div>
          </>
        )}
      </div>
    </div>
    </>
  );
}
