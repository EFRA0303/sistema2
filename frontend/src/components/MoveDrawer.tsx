'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Err } from '@/components/ui';
import { Select } from '@/components/Select';
import { Icon } from '@/components/Icon';
import { fmtDate, todayStr } from '@/lib/format';

type Kind = 'in' | 'out' | 'adjust';
const TITLE: Record<Kind, string> = { in: 'Registrar ingreso', out: 'Registrar salida', adjust: 'Ajuste de lote' };
const SAVE: Record<Kind, string> = { in: 'Guardar ingreso', out: 'Guardar salida', adjust: 'Guardar ajuste' };

/** Panel lateral para registrar entradas, salidas y ajustes de lote de un producto. */
export function MoveDrawer({ product, initialType = 'in', onClose, onDone }: { product: any; initialType?: string; onClose: () => void; onDone: () => void }) {
  const [type, setType] = useState<Kind>((['in', 'out', 'adjust'].includes(initialType) ? initialType : 'in') as Kind);
  const hasLots = (product.batches || []).length > 0;
  const [target, setTarget] = useState<'new' | 'existing'>('new');
  const [f, setF] = useState<any>({ manufacturerLot: '', quantity: '', receivedAt: todayStr(), expiresAt: '', supplierId: '', batchId: '', reason: '' });
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [newSup, setNewSup] = useState<string | null>(null); const [supBusy, setSupBusy] = useState(false);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((s: any) => ({ ...s, [k]: v }));
  const loadSup = () => api('/suppliers', { query: { limit: 500, active: true } }).then((r) => setSuppliers(r.data)).catch(() => {});
  useEffect(() => { loadSup(); }, []);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);

  const nextCode = `${product.code ?? 'PRD-????'}-L${Number(product.lotCounter ?? 0) + 1}`;
  const isNew = type === 'in' && target === 'new';
  const batches = (product.batches || []).filter((b: any) => type === 'adjust' || type === 'in' || Number(b.quantity) > 0);
  const chosen = (product.batches || []).find((b: any) => b.id === f.batchId);

  async function addSupplier() {
    const name = (newSup ?? '').trim(); if (!name) return;
    setSupBusy(true); setErr('');
    try { const s = await api('/suppliers', { method: 'POST', body: { name } }); await loadSup(); set('supplierId', s.id); setNewSup(null); }
    catch (e: any) { setErr(e.message); } finally { setSupBusy(false); }
  }
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const body: any = { type, productId: product.id, quantity: Number(f.quantity), reason: f.reason || undefined };
      if (type === 'in') {
        body.supplierId = f.supplierId || undefined; body.receivedAt = f.receivedAt || undefined;
        if (target === 'new') { body.manufacturerLot = f.manufacturerLot || undefined; body.expiresAt = f.expiresAt || undefined; } else body.batchId = f.batchId;
      } else body.batchId = f.batchId || undefined;
      await api('/inventory/movements', { method: 'POST', body }); onDone(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="overlay drawer-ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="drawer" onSubmit={go}>
        <div className="drawer-head"><h2>{TITLE[type]}</h2><button type="button" className="btn sm" onClick={onClose} aria-label="Cerrar">✕</button></div>
        <div className="drawer-body">
          <div className="dr-prod"><Icon name="inventory" size={18} /><span><b>{product.name}</b> · {product.code ?? '—'}</span><span className="muted small">Existencia: {Number(product.currentStock)} {product.unit}</span></div>
          <div className="seg dr-seg">{([['in', 'Entrada'], ['out', 'Salida'], ['adjust', 'Ajuste de lote']] as [Kind, string][]).map(([k, l]) => <button key={k} type="button" className={type === k ? 'on' : ''} onClick={() => { setType(k); setF((s: any) => ({ ...s, batchId: '' })); }}>{l}</button>)}</div>

          {type === 'in' && <>
            <div className="seg dr-seg"><button type="button" className={target === 'new' ? 'on' : ''} onClick={() => { setTarget('new'); set('batchId', ''); }}>Nuevo lote</button><button type="button" className={target === 'existing' ? 'on' : ''} disabled={!hasLots} onClick={() => setTarget('existing')}>Lote existente</button></div>
            <div className="small muted dr-note">Si recibes más unidades del mismo lote, elige «Lote existente».</div>
            {isNew ? <>
              <div><label className="f">Código interno automático</label><input className="input" disabled value={nextCode} /><div className="small muted">Se asigna al guardar.</div></div>
              <div><label className="f">Lote del fabricante</label><input className="input" value={f.manufacturerLot} onChange={(e) => set('manufacturerLot', e.target.value)} placeholder="Ej. GC-2611" /><div className="small muted">Copia el código del envase, si existe.</div></div>
            </> : <div><label className="f req">Lote al que se suma</label>
              <Select className="input" required value={f.batchId} onChange={(e) => set('batchId', e.target.value)}><option value="">— Seleccione —</option>{batches.map((b: any) => <option key={b.id} value={b.id}>{b.lotCode}{b.manufacturerLot ? ` (${b.manufacturerLot})` : ''} · {b.expiresAt ? 'vence ' + fmtDate(b.expiresAt) : 'sin vencimiento'} · {Number(b.quantity)}</option>)}</Select>
              {chosen && <div className="small muted">Hoy tiene {Number(chosen.quantity)} {product.unit}. Su vencimiento no cambia.</div>}</div>}
            <div><label className="f req">Cantidad de ingreso</label><div className="dr-qty"><input className="input" required type="number" step="0.01" min="0.01" value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /><span>{product.unit}</span></div></div>
            <div><label className="f req">Fecha de ingreso</label><input className="input" required type="date" max={todayStr()} value={f.receivedAt} onChange={(e) => set('receivedAt', e.target.value)} /></div>
            {isNew && <div><label className="f">Vencimiento</label><input className="input" type="date" min={f.receivedAt || undefined} value={f.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} /><div className="small muted">Déjalo vacío si el producto no vence.</div></div>}
            <div><label className="f">Proveedor</label>
              <Select className="input" value={f.supplierId} onChange={(e) => set('supplierId', e.target.value)}><option value="">Sin proveedor</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
              {newSup === null ? <button type="button" className="linkbtn" onClick={() => setNewSup('')}>+ Nuevo proveedor</button>
                : <div className="dr-qty" style={{ marginTop: 6 }}><input className="input" autoFocus placeholder="Nombre del proveedor" value={newSup} onChange={(e) => setNewSup(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSupplier(); } }} /><button type="button" className="btn sm primary" disabled={supBusy || !newSup.trim()} onClick={addSupplier}>Agregar</button><button type="button" className="btn sm" onClick={() => setNewSup(null)}>✕</button></div>}</div>
            <div><label className="f">Motivo</label><input className="input" value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder="Compra, donación…" /></div>
          </>}

          {type !== 'in' && <>
            <div><label className="f" >{type === 'adjust' ? 'Lote a ajustar' : 'Lote (vacío = el primero que vence)'}</label>
              <Select className="input" required={type === 'adjust'} value={f.batchId} onChange={(e) => set('batchId', e.target.value)}><option value="">{type === 'adjust' ? '— Seleccione —' : 'Automático (FEFO)'}</option>{batches.map((b: any) => <option key={b.id} value={b.id}>{b.lotCode} · {b.expiresAt ? 'vence ' + fmtDate(b.expiresAt) : 'sin vencimiento'} · {Number(b.quantity)}</option>)}</Select></div>
            <div><label className="f req">{type === 'adjust' ? 'Nueva cantidad del lote' : 'Cantidad'}</label><div className="dr-qty"><input className="input" required type="number" step="0.01" min={type === 'adjust' ? '0' : '0.01'} value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /><span>{product.unit}</span></div>
              {type === 'adjust' && chosen && <div className="small muted">Ahora tiene {Number(chosen.quantity)} {product.unit}.</div>}</div>
            <div><label className="f">Motivo</label><input className="input" value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder={type === 'out' ? 'Merma, vencimiento…' : 'Conteo físico, corrección…'} /></div>
          </>}

          <div className="dr-info"><Icon name="layers" size={16} />{type === 'in' ? (isNew ? 'Al guardar se crea el lote y su movimiento de entrada.' : 'Al guardar se suma al lote y queda su movimiento de entrada.') : type === 'out' ? 'Descuenta del lote indicado, o del que vence primero si lo dejas automático.' : 'Fija la cantidad del lote y registra la diferencia como ajuste.'}</div>
          <Err msg={err} />
        </div>
        <div className="drawer-foot"><button className="btn primary" disabled={busy}><Icon name="arrow" size={16} /> {SAVE[type]}</button><button type="button" className="btn" onClick={onClose}>Cancelar</button></div>
      </form>
    </div>
  );
}
