'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Err } from '@/components/ui';
import { Select } from '@/components/Select';
import { Icon } from '@/components/Icon';
import { currencySymbol } from '@/lib/currency';
import { fmtDate, todayStr, money } from '@/lib/format';

export type MoveKind = 'in' | 'out' | 'adjust';
const TITLE: Record<MoveKind, string> = { in: 'Registrar ingreso', out: 'Registrar salida', adjust: 'Ajuste de lote' };
const SAVE: Record<MoveKind, string> = { in: 'Guardar ingreso', out: 'Guardar salida', adjust: 'Guardar ajuste' };
const OK: Record<MoveKind, string> = { in: 'Ingreso registrado', out: 'Salida registrada', adjust: 'Ajuste registrado' };
const blank = () => ({ quantity: '', receivedAt: todayStr(), expiresAt: '', unitCost: '', supplier: '', batchId: '', reason: '' });

/** Panel para registrar entradas, salidas y ajustes de lote. Va dentro de la ventana de lotes y se queda abierto al guardar. */
export function MovePanel({ product, type, onType, onDone }: { product: any; type: MoveKind; onType: (t: MoveKind) => void; onDone: () => void }) {
  const hasLots = (product.batches || []).length > 0;
  const [target, setTarget] = useState<'new' | 'existing'>('new');
  const [f, setF] = useState<any>(blank());
  const [sugg, setSugg] = useState<string[]>([]);
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => { setOk(''); setF((s: any) => ({ ...s, [k]: v })); };
  useEffect(() => { api('/inventory/suppliers').then((r) => setSugg(r.data)).catch(() => {}); }, [product.currentStock]);
  useEffect(() => { setErr(''); setOk(''); setF(blank()); setTarget('new'); }, [product.id]);

  const nextCode = `${product.code ?? 'PRD-????'}-L${Number(product.lotCounter ?? 0) + 1}`;
  const isNew = type === 'in' && target === 'new';
  const batches = (product.batches || []).filter((b: any) => type === 'adjust' || type === 'in' || Number(b.quantity) > 0);
  const chosen = (product.batches || []).find((b: any) => b.id === f.batchId);

  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(''); setOk('');
    try {
      const body: any = { type, productId: product.id, quantity: Number(f.quantity), reason: f.reason || undefined };
      if (type === 'in') {
        body.supplier = f.supplier.trim() || undefined; body.unitCost = f.unitCost === '' ? undefined : Number(f.unitCost); body.receivedAt = f.receivedAt || undefined;
        if (target === 'new') { body.expiresAt = f.expiresAt || undefined; } else body.batchId = f.batchId;
      } else body.batchId = f.batchId || undefined;
      const r = await api('/inventory/movements', { method: 'POST', body });
      setOk(type === 'in' && target === 'new' && r?.batch?.lotCode ? `${OK[type]} en el lote ${r.batch.lotCode}` : OK[type]);
      setF(blank()); onDone();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <form className="mp" onSubmit={go}>
      <div className="mp-head"><h2>{TITLE[type]}</h2></div>
      <div className="mp-body">
        <div className="dr-prod"><Icon name="inventory" size={18} /><span><b>{product.name}</b> · {product.code ?? '—'}</span><span className="muted small">Existencia: {Number(product.currentStock)} {product.unit}</span></div>
        <div className="seg dr-seg">{([['in', 'Entrada'], ['out', 'Salida'], ['adjust', 'Ajuste de lote']] as [MoveKind, string][]).map(([k, l]) => <button key={k} type="button" className={type === k ? 'on' : ''} onClick={() => { onType(k); setErr(''); setOk(''); setF((s: any) => ({ ...s, batchId: '', quantity: '' })); }}>{l}</button>)}</div>

        {type === 'in' && <>
          <div className="seg dr-seg"><button type="button" className={target === 'new' ? 'on' : ''} onClick={() => { setTarget('new'); set('batchId', ''); }}>Nuevo lote</button><button type="button" className={target === 'existing' ? 'on' : ''} disabled={!hasLots} onClick={() => setTarget('existing')}>Lote existente</button></div>
          <div className="small muted dr-note">Si recibes más unidades del mismo lote, elige «Lote existente».</div>
          {isNew ? <>
            <div><label className="f">Código interno automático</label><input className="input" disabled value={nextCode} /><div className="small muted">Se asigna al guardar.</div></div>
          </> : <div><label className="f req">Lote al que se suma</label>
            <Select className="input" required value={f.batchId} onChange={(e) => set('batchId', e.target.value)}><option value="">— Seleccione —</option>{batches.map((b: any) => <option key={b.id} value={b.id}>{b.lotCode} · {b.expiresAt ? 'vence ' + fmtDate(b.expiresAt) : 'sin vencimiento'} · {Number(b.quantity)}</option>)}</Select>
            {chosen && <div className="small muted">Hoy tiene {Number(chosen.quantity)} {product.unit}. Su vencimiento no cambia.</div>}</div>}
          <div className="g2">
            <div><label className="f req">Cantidad de ingreso</label><div className="dr-qty"><input className="input" required type="number" step="0.01" min="0.01" value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /><span>{product.unit}</span></div></div>
            <div><label className="f req">Fecha de ingreso</label><input className="input" required type="date" max={todayStr()} value={f.receivedAt} onChange={(e) => set('receivedAt', e.target.value)} /></div>
          </div>
          <div className="g2">
            {isNew ? <div><label className="f">Vencimiento</label><input className="input" type="date" min={f.receivedAt || undefined} value={f.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} /></div> : <div />}
            <div><label className="f">Proveedor</label><input className="input" list="mp-sup" maxLength={80} value={f.supplier} onChange={(e) => set('supplier', e.target.value)} placeholder="Ej. Nivea" /><datalist id="mp-sup">{sugg.map((n) => <option key={n} value={n} />)}</datalist></div>
          </div>
          <div className="g2">
            <div><label className="f">Costo por unidad ({currencySymbol()})</label><input className="input" type="number" step="0.01" min="0" value={f.unitCost} onChange={(e) => set('unitCost', e.target.value)} placeholder="Lo que pagaste por cada unidad" />
              <div className="small muted">{f.unitCost !== '' && Number(f.quantity) > 0 ? <>Costo total de este ingreso: <b>{money(Number(f.unitCost) * Number(f.quantity))}</b></> : 'Sirve para calcular la ganancia. Si lo dejas vacío, queda «Sin costo».'}</div></div>
            <div><label className="f">Motivo</label><input className="input" value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder="Compra, donación…" /></div>
          </div>
          {!isNew && chosen && f.unitCost !== '' && <div className="small muted dr-note">{chosen.unitCost != null ? `Este lote costaba ${money(chosen.unitCost)} por unidad; al sumar a otro precio se guarda el costo promedio.` : 'Este lote no tenía costo; se le asigna este.'}</div>}
        </>}

        {type !== 'in' && <>
          <div><label className="f">{type === 'adjust' ? 'Lote a ajustar' : 'Lote (vacío = el primero que vence)'}</label>
            <Select className="input" required={type === 'adjust'} value={f.batchId} onChange={(e) => set('batchId', e.target.value)}><option value="">{type === 'adjust' ? '— Seleccione —' : 'Automático (FEFO)'}</option>{batches.map((b: any) => <option key={b.id} value={b.id}>{b.lotCode} · {b.expiresAt ? (b.expiresAt < todayStr() ? 'VENCIDO ' : 'vence ') + fmtDate(b.expiresAt) : 'sin vencimiento'} · {Number(b.quantity)}</option>)}</Select></div>
          <div><label className="f req">{type === 'adjust' ? 'Nueva cantidad del lote' : 'Cantidad'}</label><div className="dr-qty"><input className="input" required type="number" step="0.01" min={type === 'adjust' ? '0' : '0.01'} value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /><span>{product.unit}</span></div>
            {type === 'adjust' && chosen && <div className="small muted">Ahora tiene {Number(chosen.quantity)} {product.unit}.</div>}</div>
          <div><label className="f">Motivo</label><input className="input" value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder={type === 'out' ? 'Merma, vencimiento…' : 'Conteo físico, corrección…'} /></div>
        </>}

        <div className="dr-info"><Icon name="layers" size={16} />{type === 'in' ? (isNew ? 'Al guardar se crea el lote y su movimiento de entrada.' : 'Al guardar se suma al lote y queda su movimiento de entrada.') : type === 'out' ? 'Descuenta del lote indicado, o del que vence primero si lo dejas automático.' : 'Fija la cantidad del lote y registra la diferencia como ajuste.'}</div>
        {ok && <div className="mp-ok">✓ {ok}</div>}
        <Err msg={err} />
      </div>
      <div className="mp-foot"><button className="btn primary" disabled={busy}><Icon name="arrow" size={16} /> {SAVE[type]}</button></div>
    </form>
  );
}
