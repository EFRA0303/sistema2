'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { L, fmtDate, fmtDateTime, money, opts , payOpts } from '@/lib/format';
import { currencySymbol } from '@/lib/currency';
import { Err, Modal, Pill } from './ui';
import { Select } from '@/components/Select';
import { Icon } from '@/components/Icon';
import { PurchaseReceiptModal } from './patient/PurchaseReceipt';

export function printReceipt(n: any) {
  const w = window.open('', '_blank', 'width=720,height=900'); if (!w) return;
  const rows = (n.items || []).map((i: any) => `<tr><td>${i.description}</td><td style="text-align:right">${i.quantity}</td><td style="text-align:right">${money(i.unitPrice)}</td><td style="text-align:right">${money(i.quantity * i.unitPrice)}</td></tr>`).join('');
  const pays = (n.payments || []).map((p: any) => `<tr><td>${fmtDateTime(p.paidAt)}</td><td>${L.method[p.method] || p.method}</td><td>${L.ptype[p.type] || p.type}</td><td style="text-align:right">${money(p.amount)}</td></tr>`).join('');
  w.document.write(`<html><head><title>${n.number}</title><style>body{font:14px system-ui;padding:32px;color:#222}table{width:100%;border-collapse:collapse;margin:10px 0}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left}h1{font-family:Georgia;margin:0}.r{text-align:right}small{color:#666}</style></head><body>
  <h1>Recibo de pago ${n.number}</h1><small>Comprobante interno — no es factura fiscal</small>
  <p><b>Paciente:</b> ${n.patient?.firstName ?? ''} ${n.patient?.lastName ?? ''} (${n.patient?.code ?? ''})<br><b>Fecha:</b> ${fmtDate(n.soldOn)}<br><b>Concepto:</b> ${n.concept}</p>
  <table><tr><th>Descripción</th><th class="r">Cant.</th><th class="r">P. unit.</th><th class="r">Importe</th></tr>${rows}</table>
  <p class="r">Subtotal: ${money(n.subtotal)}<br>Descuento: ${money(n.discount)}<br><b>Total: ${money(n.total)}</b><br>Pagado: ${money(n.paid)}<br><b>Saldo: ${money(n.balance)}</b></p>
  <h3>Pagos</h3><table><tr><th>Fecha</th><th>Método</th><th>Tipo</th><th class="r">Monto</th></tr>${pays}</table>
  ${n.status === 'cancelled' ? `<p style="color:#a00"><b>ANULADA:</b> ${n.cancelReason ?? ''}</p>` : ''}
  <script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

export function PayModal({ note, onClose, onDone }: { note: any; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(String(note.balance)); const [method, setMethod] = useState('cash'); const [reference, setRef] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api(`/sales/${note.id}/payments`, { method: 'POST', body: { amount: Number(amount), method, reference: reference || undefined } }); onDone(); onClose(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Registrar cobro · ${note.number}`} onClose={onClose}>
      <p className="muted">Total {money(note.total)} · Pagado {money(note.paid)} · <b>Saldo {money(note.balance)}</b></p>
      <form onSubmit={go}><div className="form">
        <div><label className="f req">Monto</label><input className="input" type="number" step="0.01" min="0.01" max={note.balance} value={amount} onChange={(e) => setAmount(e.target.value)} required /></div>
        <div><label className="f">Método de pago</label><Select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{payOpts().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></div>
        <div className="full"><label className="f">Referencia (N° de transferencia, voucher…)</label><input className="input" value={reference} onChange={(e) => setRef(e.target.value)} /></div>
      </div><Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Registrar cobro</button></div></form>
    </Modal>
  );
}

export function SaleDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const [n, setN] = useState<any>(); const [rows, setRows] = useState<any[]>([]); const [rcpt, setRcpt] = useState(false);
  useEffect(() => {
    api(`/sales/${id}`).then((x) => {
      setN(x);
      api('/patient-treatments', { query: { patientId: x.patientId, limit: 500 } }).then((r) => setRows((r.data || []).filter((t: any) => t.saleNoteId === id))).catch(() => {});
    });
  }, [id]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && !rcpt && onClose();
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [onClose, rcpt]);
  const pk = rows.find((r) => r.package)?.package;
  const kind = rows.length ? (pk ? (pk.custom ? 'Paquete personalizado' : 'Paquete del spa') : 'Tratamiento suelto') : '';
  const title = rows.length ? (pk ? (pk.custom ? String(pk.name).split(' · ')[0] : pk.name) : rows.length === 1 ? rows[0].treatment?.name : n?.concept) : '';
  const code = pk?.code ?? (rows.length === 1 ? rows[0].treatment?.code : null);
  const totalSes = rows.reduce((a, r) => a + Number(r.totalSessions || 0), 0);
  const ses = (k: number) => `${k} ${k === 1 ? 'sesión' : 'sesiones'}`;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide rp">
        {!n ? <div className="empty">Cargando…</div> : (
          <>
            <div className="rp-head">
              <div className="rp-title"><h2>Recibo de pago</h2><span className="rp-num">{n.number}</span></div>
              <div className="rp-head-r"><Pill value={n.status} label={L.sale[n.status]} /><button className="btn sm rp-x" onClick={onClose} aria-label="Cerrar"><Icon name="close" size={18} /></button></div>
            </div>
            <div className="rp-meta"><span><small>Paciente</small> <b>{n.patient?.firstName} {n.patient?.lastName}</b></span><span><small>Fecha del recibo</small> {fmtDate(n.soldOn)}</span></div>
            <div className="rp-grid">
              <section className="rp-card">
                <h3>{rows.length ? (pk ? 'Paquete adquirido' : 'Tratamiento adquirido') : 'Detalle'}</h3>
                {rows.length ? (
                  <div className="rp-pack">
                    <div className="rp-pname">{title}</div>
                    <div className="muted">{kind}{code ? ` · ${code}` : ''}</div>
                    <div className="rp-inc"><b>Tratamientos incluidos</b><span className="rp-chip">{ses(totalSes)} en total</span></div>
                    <ul className="rp-list">{rows.map((r) => <li key={r.id}><span>{r.treatment?.name}</span><span>{ses(Number(r.totalSessions || 0))}</span></li>)}</ul>
                  </div>
                ) : (
                  <div className="rp-pack"><ul className="rp-list">{n.items.map((i: any, k: number) => <li key={k}><span>{i.description}{i.quantity > 1 ? ` × ${i.quantity}` : ''}</span><span>{money(i.quantity * i.unitPrice)}</span></li>)}</ul></div>
                )}
              </section>
              <section className="rp-card">
                <h3>Resumen del pago</h3>
                <dl className="rp-sum">
                  {Number(n.discount) > 0 && <div><dt>Descuento</dt><dd>{money(n.discount)}</dd></div>}
                  <div className="tot"><dt>{pk ? 'Total del paquete' : 'Total'}</dt><dd>{money(n.total)}</dd></div>
                  <div className="paid"><dt>Pagado</dt><dd>{money(n.paid)}</dd></div>
                </dl>
                {Number(n.balance) > 0 ? <div className="rp-bal"><span>Saldo pendiente</span><b>{money(n.balance)}</b></div> : <div className="rp-bal ok rp-paidbig"><span>Pagado</span></div>}
              </section>
            </div>
            <section className="rp-card">
              <h3>Pagos registrados</h3>
              <div className="rp-scroll"><table className="t"><thead><tr><th>Fecha y hora</th><th>Método</th><th>Tipo</th><th>Referencia</th><th className="right">Monto</th></tr></thead>
                <tbody>{n.payments.length ? n.payments.map((p: any) => <tr key={p.id}><td>{fmtDateTime(p.paidAt)}</td><td>{L.method[p.method]}</td><td>{L.ptype[p.type]}</td><td>{p.reference || '—'}</td><td className="right">{money(p.amount)}</td></tr>) : <tr><td colSpan={5} className="muted">Aún no hay pagos registrados.</td></tr>}</tbody></table></div>
            </section>
            {n.status === 'cancelled' && <div className="err">Anulado: {n.cancelReason}</div>}
            <div className="rp-foot"><button className="btn rp-print" onClick={() => setRcpt(true)}><Icon name="printer" size={18} /> Imprimir comprobante</button></div>
          </>
        )}
      </div>
      {rcpt && <PurchaseReceiptModal saleNoteId={id} onClose={() => setRcpt(false)} />}
    </div>
  );
}

export function NewSaleModal({ patientId, onClose, onDone }: { patientId?: string; onClose: () => void; onDone: () => void }) {
  const [pid, setPid] = useState(patientId || ''); const [patients, setPatients] = useState<any[]>([]);
  const [concept, setConcept] = useState(''); const [discount, setDiscount] = useState('0');
  const [items, setItems] = useState<{ description: string; quantity: number; unitPrice: number; productId?: string }[]>([{ description: '', quantity: 1, unitPrice: 0 }]);
  const [forSale, setForSale] = useState<any[]>([]);
  useEffect(() => { api('/sales/meta/products').then((r) => setForSale(r.data)).catch(() => {}); }, []);
  const [adv, setAdv] = useState('0'); const [method, setMethod] = useState('cash'); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!patientId) api('/patients', { query: { limit: 1000 } }).then((r) => setPatients(r.data)); }, [patientId]);
  const subtotal = items.reduce((a, i) => a + i.quantity * i.unitPrice, 0);
  const upd = (k: number, p: any) => setItems((x) => x.map((it, i) => (i === k ? { ...it, ...p } : it)));
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await api('/sales', { method: 'POST', body: { patientId: pid, concept: concept || items[0].description, items, discount: Number(discount), advance: Number(adv) > 0 ? { amount: Number(adv), method } : undefined } });
      onDone(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Nuevo recibo de pago" onClose={onClose} wide>
      <form onSubmit={go} className="stack">
        {!patientId && <div><label className="f req">Paciente</label><Select className="input" value={pid} onChange={(e) => setPid(e.target.value)} required><option value="">— Seleccione —</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.firstName} {p.lastName}</option>)}</Select></div>}
        <div><label className="f">Concepto</label><input className="input" value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="Ej. Venta de producto / sesión suelta" /></div>
        <table className="t"><thead><tr><th>Descripción</th><th style={{ width: 90 }}>Cant.</th><th style={{ width: 130 }}>P. unitario</th><th className="right" style={{ width: 110 }}>Importe</th><th /></tr></thead>
          <tbody>{items.map((it, k) => (
            <tr key={k}><td>{it.productId
                ? <div className="u-two"><b>{it.description}</b><small>Producto · descuenta del inventario</small></div>
                : <input className="input" value={it.description} required placeholder="Ej. Sesión suelta / servicio" onChange={(e) => upd(k, { description: e.target.value })} />}</td>
              <td><input className="input" type="number" min="1" max={it.productId ? Number(forSale.find((p) => p.id === it.productId)?.currentStock ?? 9999) : undefined} value={it.quantity} onChange={(e) => upd(k, { quantity: Number(e.target.value) })} /></td>
              <td><input className="input" type="number" min="0" step="0.01" value={it.unitPrice} disabled={!!it.productId} onChange={(e) => upd(k, { unitPrice: Number(e.target.value) })} /></td>
              <td className="right">{money(it.quantity * it.unitPrice)}</td><td>{items.length > 1 && <button type="button" className="btn link" onClick={() => setItems((x) => x.filter((_, i) => i !== k))}>✕</button>}</td></tr>
          ))}</tbody></table>
        <div className="row wrap">
          <button type="button" className="btn sm" onClick={() => setItems((x) => [...x, { description: '', quantity: 1, unitPrice: 0 }])}>+ Agregar ítem</button>
          {forSale.length > 0 && (
            <Select className="input" style={{ width: 'auto', minWidth: 300 }} value="" onChange={(e) => {
              const p = forSale.find((x) => x.id === e.target.value); if (!p) return;
              const row = { description: p.name, quantity: 1, unitPrice: Number(p.salePrice), productId: p.id };
              setItems((x) => (x.length === 1 && !x[0].description && !x[0].productId ? [row] : [...x, row]));
            }}>
              <option value="">+ Agregar producto a la venta…</option>
              {forSale.map((p) => <option key={p.id} value={p.id} disabled={Number(p.currentStock) <= 0}>{p.name} · {money(p.salePrice)} · stock {p.currentStock} {p.unit}{Number(p.currentStock) <= 0 ? ' (agotado)' : ''}</option>)}
            </Select>
          )}
        </div>
        <div className="form">
          <div><label className="f">Descuento ({currencySymbol()})</label><input className="input" type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
          <div className="right"><div className="muted">Subtotal {money(subtotal)}</div><div style={{ fontSize: 20, fontWeight: 700 }}>Total {money(subtotal - Number(discount))}</div></div>
          <div><label className="f">Anticipo / pago inicial ({currencySymbol()})</label><input className="input" type="number" min="0" step="0.01" value={adv} onChange={(e) => setAdv(e.target.value)} /></div>
          <div><label className="f">Método del anticipo</label><Select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{payOpts().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></div>
        </div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Crear nota</button></div>
      </form>
    </Modal>
  );
}
