'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CrudTable } from '@/components/CrudTable';
import { Empty, Err, Modal, Pill, Tabs } from '@/components/ui';
import { L, fmtDate, fmtDateTime, todayStr } from '@/lib/format';

function MoveModal({ product, onClose, onDone }: { product: any; onClose: () => void; onDone: () => void }) {
  const [type, setType] = useState('in');
  const [f, setF] = useState<any>({ lotCode: '', expiresAt: '', quantity: '', batchId: '', reason: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((s: any) => ({ ...s, [k]: v }));
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/inventory/movements', { method: 'POST', body: { type, productId: product.id, quantity: Number(f.quantity), lotCode: f.lotCode || undefined, expiresAt: f.expiresAt || undefined, batchId: f.batchId || undefined, reason: f.reason || undefined } }); onDone(); onClose(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  const batches = (product.batches || []).filter((b: any) => type === 'adjust' || Number(b.quantity) > 0);
  return (
    <Modal title={`Movimiento · ${product.name}`} onClose={onClose}>
      <form onSubmit={go} className="stack">
        <div className="row">{[['in', 'Entrada'], ['out', 'Salida'], ['adjust', 'Ajuste de lote']].map(([k, l]) => <label key={k} className="row"><input type="radio" checked={type === k} onChange={() => setType(k)} /> {l}</label>)}</div>
        <div className="form">
          {type === 'in' && <><div><label className="f req">Lote</label><input className="input" required value={f.lotCode} onChange={(e) => set('lotCode', e.target.value)} /></div>
            <div><label className="f">Fecha de vencimiento</label><input className="input" type="date" min={todayStr()} value={f.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} /></div></>}
          {type !== 'in' && <div className="full"><label className="f">{type === 'adjust' ? 'Lote a ajustar' : 'Lote (vacío = primero que vence)'}</label>
            <select className="input" required={type === 'adjust'} value={f.batchId} onChange={(e) => set('batchId', e.target.value)}><option value="">{type === 'adjust' ? '— Seleccione —' : 'Automático (FEFO)'}</option>{batches.map((b: any) => <option key={b.id} value={b.id}>{b.lotCode} · vence {fmtDate(b.expiresAt)} · {b.quantity}</option>)}</select></div>}
          <div><label className="f req">{type === 'adjust' ? 'Nueva cantidad del lote' : 'Cantidad'} ({product.unit})</label><input className="input" required type="number" step="0.01" min="0" value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /></div>
          <div><label className="f">Motivo</label><input className="input" value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder={type === 'in' ? 'Compra, donación…' : 'Merma, ajuste…'} /></div>
        </div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Registrar</button></div>
      </form>
    </Modal>
  );
}

function Movements() {
  const [rows, setRows] = useState<any[]>();
  useEffect(() => { api('/inventory/movements', { query: { limit: 200 } }).then((r) => setRows(r.data)); }, []);
  if (!rows) return <Empty>Cargando…</Empty>;
  return (
    <div className="table-wrap"><table className="t"><thead><tr><th>Fecha</th><th>Producto</th><th>Lote</th><th>Tipo</th><th className="right">Cantidad</th><th>Motivo</th></tr></thead>
      <tbody>{rows.map((m) => <tr key={m.id}><td className="nowrap">{fmtDateTime(m.createdAt)}</td><td>{m.product?.name}</td><td>{m.batch?.lotCode ?? '—'}</td><td><Pill value={m.type === 'out' ? 'warn' : m.type === 'in' ? 'ok' : 'info'} label={L.move[m.type]} /></td><td className="right">{m.type === 'out' ? '-' : m.type === 'in' ? '+' : ''}{m.quantity}</td><td>{m.reason}{m.sessionId ? ' (sesión)' : ''}</td></tr>)}</tbody></table>
      {!rows.length && <Empty>Sin movimientos</Empty>}</div>
  );
}

export default function InventoryPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('products'); const [mv, setMv] = useState<any>(); const [rk, setRk] = useState(0);
  const t = todayStr(); const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Productos e inventario</h1><p>Lotes, vencimientos y stock mínimo. Las sesiones descuentan productos automáticamente (primero el lote que vence antes).</p></div></div>
      <Tabs tabs={[['products', 'Productos'], ['moves', 'Movimientos']]} value={tab} onChange={setTab} />
      {tab === 'moves' ? <Movements /> : (
        <CrudTable endpoint="products" module="inventory" noun="producto" addLabel="Nuevo producto" searchable refreshKey={rk} wide allowDelete
          fields={[{ name: 'name', label: 'Nombre', required: true }, { name: 'sku', label: 'Código / SKU' }, { name: 'unit', label: 'Unidad', default: 'unidad' }, { name: 'minStock', label: 'Stock mínimo', type: 'number', step: '0.01', default: 0 },
            { name: 'active', label: 'Estado', type: 'checkbox', placeholder: 'Activo', default: true }]}
          columns={[
            { key: 'name', label: 'Producto', render: (r) => <><b>{r.name}</b><div className="small muted">{r.sku}</div></> },
            { key: 'stock', label: 'Stock', render: (r) => <b style={{ color: Number(r.currentStock) <= Number(r.minStock) ? 'var(--bad)' : undefined }}>{r.currentStock} {r.unit}</b> },
            { key: 'minStock', label: 'Mínimo' },
            { key: 'batches', label: 'Lotes', render: (r) => (r.batches || []).filter((b: any) => Number(b.quantity) > 0).map((b: any) => (
              <div key={b.id} className="small"><span className={'pill ' + (b.expiresAt && b.expiresAt < t ? 'bad' : b.expiresAt && b.expiresAt <= soon ? 'warn' : 'mute')}>{b.lotCode}</span> {b.quantity} · {b.expiresAt ? 'vence ' + fmtDate(b.expiresAt) : 'sin vencimiento'}</div>)) },
          ]}
          rowActions={(r) => can('inventory', 'create') ? <button className="btn link" onClick={() => setMv(r)}>Movimiento</button> : null} />
      )}
      {mv && <MoveModal product={mv} onClose={() => setMv(undefined)} onDone={() => setRk((x) => x + 1)} />}
    </div>
  );
}
