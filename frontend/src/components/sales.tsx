'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { L, fmtDate, fmtDateTime, money, opts } from '@/lib/format';
import { Err, Modal, Pill } from './ui';

export function printReceipt(n: any) {
  const w = window.open('', '_blank', 'width=720,height=900'); if (!w) return;
  const rows = (n.items || []).map((i: any) => `<tr><td>${i.description}</td><td style="text-align:right">${i.quantity}</td><td style="text-align:right">${money(i.unitPrice)}</td><td style="text-align:right">${money(i.quantity * i.unitPrice)}</td></tr>`).join('');
  const pays = (n.payments || []).map((p: any) => `<tr><td>${fmtDateTime(p.paidAt)}</td><td>${L.method[p.method] || p.method}</td><td>${L.ptype[p.type] || p.type}</td><td style="text-align:right">${money(p.amount)}</td></tr>`).join('');
  w.document.write(`<html><head><title>${n.number}</title><style>body{font:14px system-ui;padding:32px;color:#222}table{width:100%;border-collapse:collapse;margin:10px 0}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left}h1{font-family:Georgia;margin:0}.r{text-align:right}small{color:#666}</style></head><body>
  <h1>Nota de venta ${n.number}</h1><small>Comprobante interno — no es factura fiscal</small>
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
        <div><label className="f">Método de pago</label><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{opts('method').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
        <div className="full"><label className="f">Referencia (N° de transferencia, voucher…)</label><input className="input" value={reference} onChange={(e) => setRef(e.target.value)} /></div>
      </div><Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Registrar cobro</button></div></form>
    </Modal>
  );
}

export function SaleDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const [n, setN] = useState<any>();
  useEffect(() => { api(`/sales/${id}`).then(setN); }, [id]);
  return (
    <Modal title={n ? `Nota de venta ${n.number}` : 'Nota de venta'} onClose={onClose} wide>
      {!n ? <div className="empty">Cargando…</div> : (
        <div className="stack">
          <div className="row between wrap"><div><b>{n.patient?.firstName} {n.patient?.lastName}</b> · {fmtDate(n.soldOn)}<div className="muted">{n.concept}</div></div><Pill value={n.status} label={L.sale[n.status]} /></div>
          <table className="t"><thead><tr><th>Descripción</th><th className="right">Cant.</th><th className="right">P. unit.</th><th className="right">Importe</th></tr></thead>
            <tbody>{n.items.map((i: any, k: number) => <tr key={k}><td>{i.description}</td><td className="right">{i.quantity}</td><td className="right">{money(i.unitPrice)}</td><td className="right">{money(i.quantity * i.unitPrice)}</td></tr>)}</tbody></table>
          <div className="right">Subtotal {money(n.subtotal)} · Descuento {money(n.discount)} · <b>Total {money(n.total)}</b><br />Pagado {money(n.paid)} · <b>Saldo {money(n.balance)}</b></div>
          <h3>Pagos registrados</h3>
          <table className="t"><thead><tr><th>Fecha</th><th>Método</th><th>Tipo</th><th>Referencia</th><th className="right">Monto</th></tr></thead>
            <tbody>{n.payments.map((p: any) => <tr key={p.id}><td>{fmtDateTime(p.paidAt)}</td><td>{L.method[p.method]}</td><td>{L.ptype[p.type]}</td><td>{p.reference || '—'}</td><td className="right">{money(p.amount)}</td></tr>)}</tbody></table>
          {n.status === 'cancelled' && <div className="err">Anulada: {n.cancelReason}</div>}
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => printReceipt(n)}>Imprimir comprobante</button></div>
        </div>
      )}
    </Modal>
  );
}

export function NewSaleModal({ patientId, onClose, onDone }: { patientId?: string; onClose: () => void; onDone: () => void }) {
  const [pid, setPid] = useState(patientId || ''); const [patients, setPatients] = useState<any[]>([]);
  const [concept, setConcept] = useState(''); const [discount, setDiscount] = useState('0');
  const [items, setItems] = useState([{ description: '', quantity: 1, unitPrice: 0 }]);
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
    <Modal title="Nueva nota de venta" onClose={onClose} wide>
      <form onSubmit={go} className="stack">
        {!patientId && <div><label className="f req">Paciente</label><select className="input" value={pid} onChange={(e) => setPid(e.target.value)} required><option value="">— Seleccione —</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.firstName} {p.lastName}</option>)}</select></div>}
        <div><label className="f">Concepto</label><input className="input" value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="Ej. Venta de producto / sesión suelta" /></div>
        <table className="t"><thead><tr><th>Descripción</th><th style={{ width: 90 }}>Cant.</th><th style={{ width: 130 }}>P. unitario</th><th className="right" style={{ width: 110 }}>Importe</th><th /></tr></thead>
          <tbody>{items.map((it, k) => (
            <tr key={k}><td><input className="input" value={it.description} required onChange={(e) => upd(k, { description: e.target.value })} /></td>
              <td><input className="input" type="number" min="1" value={it.quantity} onChange={(e) => upd(k, { quantity: Number(e.target.value) })} /></td>
              <td><input className="input" type="number" min="0" step="0.01" value={it.unitPrice} onChange={(e) => upd(k, { unitPrice: Number(e.target.value) })} /></td>
              <td className="right">{money(it.quantity * it.unitPrice)}</td><td>{items.length > 1 && <button type="button" className="btn link" onClick={() => setItems((x) => x.filter((_, i) => i !== k))}>✕</button>}</td></tr>
          ))}</tbody></table>
        <div><button type="button" className="btn sm" onClick={() => setItems((x) => [...x, { description: '', quantity: 1, unitPrice: 0 }])}>+ Agregar ítem</button></div>
        <div className="form">
          <div><label className="f">Descuento (Bs)</label><input className="input" type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
          <div className="right"><div className="muted">Subtotal {money(subtotal)}</div><div style={{ fontSize: 20, fontFamily: 'Georgia' }}>Total {money(subtotal - Number(discount))}</div></div>
          <div><label className="f">Anticipo / pago inicial (Bs)</label><input className="input" type="number" min="0" step="0.01" value={adv} onChange={(e) => setAdv(e.target.value)} /></div>
          <div><label className="f">Método del anticipo</label><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{opts('method').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
        </div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Crear nota</button></div>
      </form>
    </Modal>
  );
}
