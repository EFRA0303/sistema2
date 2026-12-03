'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { fmtDate, money, payOpts } from '@/lib/format';
import { currencySymbol } from '@/lib/currency';
import { purchaseIds } from '@/lib/purchaseIds';
import { Err, Modal } from '../ui';
import { Select } from '@/components/Select';

/** Nuevo recibo de pago: abona a un paquete, vende un producto, o ambos a la vez (un solo recibo con dos líneas) */
export function ChargeModal({ patientId, sessionId, saleNoteId, onClose, onDone }: { patientId: string; sessionId?: string; saleNoteId?: string; onClose: () => void; onDone: (receiptId: string) => void }) {
  const [sales, setSales] = useState<any[]>([]); const [pts, setPts] = useState<any[]>([]); const [ses, setSes] = useState<any[]>([]); const [prods, setProds] = useState<any[]>([]);
  const [ready, setReady] = useState(false);
  const [sid, setSid] = useState(sessionId ?? '');
  const [usePk, setUsePk] = useState(!!saleNoteId); const [note, setNote] = useState(saleNoteId ?? ''); const [amount, setAmount] = useState('');
  const [useProd, setUseProd] = useState(false); const [prod, setProd] = useState(''); const [qty, setQty] = useState('1');
  const [method, setMethod] = useState('cash'); const [ref, setRef] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      api('/sales', { query: { patientId, limit: 500 } }), api('/patient-treatments', { query: { patientId, limit: 500 } }),
      api('/sessions', { query: { patientId, limit: 500 } }).catch(() => ({ data: [] })), api('/sales/meta/products').catch(() => ({ data: [] })),
    ]).then(([a, b, c, d]) => { setSales(a.data); setPts(b.data); setSes(c.data); setProds(d.data); }).catch((e) => setErr(e.message)).finally(() => setReady(true));
  }, [patientId]);

  const opts = useMemo(() => {
    const ids = purchaseIds(pts).byNote;
    return sales.filter((s) => ids.has(s.id) && !ids.get(s.id)!.cancelled && s.status !== 'cancelled' && Number(s.balance) > 0)
      .map((s) => ({ s, id: ids.get(s.id)!.id, name: ids.get(s.id)!.name })).sort((x, y) => x.id.localeCompare(y.id));
  }, [sales, pts]);
  const cur = opts.find((o) => o.s.id === note);
  const p = prods.find((x) => x.id === prod);
  const amt = Number(amount) || 0; const q = Math.max(1, Math.floor(Number(qty) || 1));
  const prodTotal = useProd && p ? Number(p.salePrice) * q : 0;
  const total = (usePk ? amt : 0) + prodTotal;
  const sorted = [...ses].sort((a, b) => +new Date(b.sessionAt) - +new Date(a.sessionAt));

  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (!usePk && !useProd) return setErr('Elija «Abonar al paquete» o «Vender producto».');
    if (usePk && (!cur || amt <= 0)) return setErr('Elija el paquete e indique el monto a abonar.');
    if (usePk && cur && amt > Number(cur.s.balance) + 0.001) return setErr(`El abono no puede superar el saldo del paquete (${money(cur.s.balance)}).`);
    if (useProd && !p) return setErr('Elija el producto a vender.');
    if (useProd && p && q > Number(p.currentStock)) return setErr(`Stock insuficiente: quedan ${p.currentStock}.`);
    setBusy(true);
    try {
      const r = await api('/sales/receipt/charge', { method: 'POST', body: { patientId, sessionId: sid || undefined, method, reference: ref || undefined,
        package: usePk ? { saleNoteId: note, amount: amt } : undefined, products: useProd ? [{ productId: prod, quantity: q }] : undefined } });
      onDone(r.receipt?.id ?? r.id);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Nuevo recibo de pago" onClose={onClose} wide>
      {!ready ? <div className="empty">Cargando…</div> : (
        <form onSubmit={go} className="stack ch">
          <div><label className="f">Sesión (opcional)</label>
            <Select className="input" value={sid} onChange={(e) => setSid(e.target.value)} disabled={!!sessionId}>
              <option value="">Sin sesión asociada</option>
              {sorted.map((x) => <option key={x.id} value={x.id}>{fmtDate(x.sessionAt)} · {x.treatment?.name ?? 'Sesión'}{x.sessionNumber ? ` · Sesión ${x.sessionNumber}` : ''}</option>)}
            </Select></div>
          <div className={'ch-box' + (usePk ? ' on' : '')}>
            <label className="ch-tg"><input type="checkbox" checked={usePk} onChange={(e) => setUsePk(e.target.checked)} /> <b>Abonar al paquete</b></label>
            {usePk && (opts.length === 0 ? <div className="muted">Este paciente no tiene paquetes con saldo pendiente.</div> : (
              <div className="form">
                <div><label className="f">Paquete</label>
                  <Select className="input" value={note} onChange={(e) => { setNote(e.target.value); setAmount(''); }}>
                    <option value="">— Seleccione —</option>
                    {opts.map((o) => <option key={o.s.id} value={o.s.id}>ID {o.id} · {o.name} · saldo {money(o.s.balance)}</option>)}
                  </Select></div>
                <div><label className="f">Monto a abonar ({currencySymbol()})</label>
                  <input className="input" type="number" min="0.01" step="0.01" max={cur ? Number(cur.s.balance) : undefined} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={cur ? `Máx. ${money(cur.s.balance)}` : ''} /></div>
              </div>))}
          </div>
          <div className={'ch-box' + (useProd ? ' on' : '')}>
            <label className="ch-tg"><input type="checkbox" checked={useProd} onChange={(e) => setUseProd(e.target.checked)} /> <b>Vender producto</b> <small className="muted">se paga completo en este cobro</small></label>
            {useProd && (prods.length === 0 ? <div className="muted">No hay productos a la venta.</div> : (
              <div className="form">
                <div><label className="f">Producto</label>
                  <Select className="input" value={prod} onChange={(e) => setProd(e.target.value)}>
                    <option value="">— Seleccione —</option>
                    {prods.map((x) => <option key={x.id} value={x.id} disabled={Number(x.currentStock) <= 0}>{x.name} · {money(x.salePrice)} · stock {x.currentStock}{Number(x.currentStock) <= 0 ? ' (agotado)' : ''}</option>)}
                  </Select></div>
                <div><label className="f">Cantidad</label><input className="input" type="number" min="1" step="1" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
              </div>))}
          </div>
          <div className="form">
            <div><label className="f">Forma de pago</label><Select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{payOpts().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></div>
            <div><label className="f">Referencia (opcional)</label><input className="input" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
          </div>
          <div className="ch-tot">
            {usePk && amt > 0 && <div><span>Abono al paquete</span><b>{money(amt)}</b></div>}
            {useProd && p && <div><span>{p.name}{q > 1 ? ` × ${q}` : ''}</span><b>{money(prodTotal)}</b></div>}
            <div className="big"><span>Total a cobrar</span><b>{money(total)}</b></div>
          </div>
          <Err msg={err} />
          <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy || total <= 0}>Registrar cobro</button></div>
        </form>)}
    </Modal>
  );
}
