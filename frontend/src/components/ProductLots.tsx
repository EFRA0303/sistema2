'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Empty, Pill } from '@/components/ui';
import { MovePanel, MoveKind } from '@/components/MovePanel';
import { fmtDate, fmtDateTime, todayStr, money } from '@/lib/format';

export type LotState = 'ok' | 'soon' | 'expired' | 'empty';
const STATE: Record<LotState, { label: string; tone: string }> = { ok: { label: 'Disponible', tone: 'ok' }, soon: { label: 'Por vencer', tone: 'warn' }, expired: { label: 'Vencido', tone: 'bad' }, empty: { label: 'Agotado', tone: 'mute' } };

/** Estado de un lote: agotado (sin unidades), vencido, por vencer (30 días) o disponible. */
export function lotState(b: any, today = todayStr()): LotState {
  const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  if (!(Number(b.quantity) > 0)) return 'empty';
  if (b.expiresAt && b.expiresAt < today) return 'expired';
  if (b.expiresAt && b.expiresAt <= soon) return 'soon';
  return 'ok';
}

const sign = (m: any) => (m.type === 'out' ? -1 : 1) * Number(m.quantity);

/** Lotes e historial de un producto: cada entrada y salida queda ligada a su lote. */
export function ProductLots({ product, initialType = 'in', onClose, onChanged }: { product: any; initialType?: MoveKind; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const [tab, setTab] = useState<'lots' | 'moves'>('lots');
  const [mvType, setMvType] = useState<MoveKind>(initialType);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  const [confirmId, setConfirmId] = useState<string>(''); const [busyId, setBusyId] = useState<string>(''); const [wErr, setWErr] = useState('');
  async function writeOff(id: string) {
    setBusyId(id); setWErr('');
    try { await api(`/inventory/batches/${id}/write-off`, { method: 'POST' }); setConfirmId(''); setSel(id); onChanged(); }
    catch (e: any) { setWErr(e.message || 'No se pudo dar de baja'); } finally { setBusyId(''); }
  }
  const openPanel = (t: MoveKind) => { setMvType(t); panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const [sel, setSel] = useState<string>('');
  const histRef = useRef<HTMLDivElement>(null); const [flash, setFlash] = useState(0);
  /** «Ver historial»: elige el lote, baja hasta su historial y lo resalta para que se note el cambio */
  const viewHistory = (id: string) => { setSel(id); setFlash((x) => x + 1); setTimeout(() => histRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80); };
  const [moves, setMoves] = useState<any[]>();
  const [fin, setFin] = useState<Record<string, any>>({});
  const t = todayStr();
  // Orden: primero lo que hay que atender (vencidos y por vencer), luego por fecha de vencimiento; agotados al final
  const lots = useMemo(() => [...(product.batches || [])].sort((a: any, b: any) => {
    const rank = (x: any) => ({ expired: 0, soon: 1, ok: 2, empty: 3 }[lotState(x, t)]);
    return rank(a) - rank(b) || String(a.expiresAt ?? '9999').localeCompare(String(b.expiresAt ?? '9999')) || String(a.lotCode).localeCompare(String(b.lotCode), undefined, { numeric: true });
  }), [product.batches, t]);
  useEffect(() => { if (!sel && lots.length) setSel(lots[0].id); }, [lots, sel]);
  useEffect(() => { setMoves(undefined); api('/inventory/movements', { query: { productId: product.id, order: 'asc', limit: 500 } }).then((r) => setMoves(r.data)).catch(() => setMoves([])); }, [product.id, product.currentStock]);

  useEffect(() => { api('/inventory/batches-finance', { query: { productId: product.id } }).then((r) => setFin(r.data || {})).catch(() => setFin({})); }, [product.id, product.currentStock]);
  const avail = lots.filter((b: any) => ['ok', 'soon'].includes(lotState(b, t))).reduce((s: number, b: any) => s + Number(b.quantity), 0);
  const expiredQty = lots.filter((b: any) => lotState(b, t) === 'expired').reduce((s: number, b: any) => s + Number(b.quantity), 0);
  const physical = lots.reduce((s: number, b: any) => s + Number(b.quantity), 0);
  const cur = lots.find((b: any) => b.id === sel);

  // Historial del lote elegido con su saldo acumulado
  const lotHist = useMemo(() => {
    let bal = 0;
    return (moves || []).filter((m) => m.batchId === sel).map((m) => { bal += sign(m); return { ...m, balance: bal }; });
  }, [moves, sel]);
  const allHist = useMemo(() => {
    const bal: Record<string, number> = {};
    return (moves || []).map((m) => { bal[m.batchId ?? '-'] = (bal[m.batchId ?? '-'] ?? 0) + sign(m); return { ...m, balance: bal[m.batchId ?? '-'] }; }).reverse();
  }, [moves]);
  const mvPill = (m: any) => <Pill value={m.type === 'out' ? 'warn' : m.type === 'in' ? 'ok' : 'info'} label={m.type === 'out' ? 'Salida' : m.type === 'in' ? 'Entrada' : 'Ajuste'} />;
  const qty = (m: any) => <b style={{ color: m.type === 'out' || Number(m.quantity) < 0 ? 'var(--warn)' : 'var(--ok)' }}>{m.type === 'out' ? '−' : Number(m.quantity) > 0 ? '+' : ''}{Math.abs(Number(m.quantity))}</b>;

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className="modal lotwin">
    <div className="lw-left">
      <div className="modal-head"><h2>Lotes e historial del producto</h2><button className="btn sm lw-x" onClick={onClose} aria-label="Cerrar">✕</button></div>
      <p className="muted small" style={{ marginTop: -6 }}>Cada entrada y salida queda vinculada a su lote. El código de lote es el del producto más su número (L1, L2…).</p>
      <div className="lt-head">
        <Avatar kind="products" id={product.id} photoAt={product.photoAt} name={product.name} size={64} />
        <div className="lt-title"><h3>{product.name}</h3><div className="muted">{[product.code, product.category?.name, product.unit].filter(Boolean).join(' · ')}</div>
          <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
            <span className="pill ok"><Icon name="inventory" size={14} /> {avail} {product.unit} disponibles</span>
            {expiredQty > 0 && <span className="pill bad"><Icon name="alerts" size={14} /> {expiredQty} {product.unit} vencidos</span>}
          </div></div>
        {can('inventory', 'create') && <div className="lt-act"><button className="btn primary" onClick={() => openPanel('in')}>+ Registrar ingreso</button><button className="btn" onClick={() => openPanel('out')}>Salida / ajuste</button></div>}
      </div>

      <div className="tabs" style={{ marginTop: 14 }}><button className={tab === 'lots' ? 'on' : ''} onClick={() => setTab('lots')}>Lotes del producto</button><button className={tab === 'moves' ? 'on' : ''} onClick={() => setTab('moves')}>Todos los movimientos</button></div>

      {tab === 'lots' ? (
        <div className="stack" style={{ marginTop: 12 }}>
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Código de lote</th><th className="right">Cantidad</th><th className="right">Costo unit.</th><th>Ingreso</th><th>Vencimiento</th><th>Estado</th><th /></tr></thead>
            <tbody>{lots.map((b: any) => { const s = STATE[lotState(b, t)]; return (
              <tr key={b.id} className={'lt-row' + (b.id === sel ? ' on' : '')} onClick={() => viewHistory(b.id)} title="Clic para ver el historial de este lote">
                <td><b>{b.lotCode}</b>{b.supplier && <div className="small muted">Proveedor: {b.supplier}</div>}</td>
                <td className="right"><b>{Number(b.quantity)}</b> <span className="muted small">{product.unit}</span></td>
                <td className="right">{b.unitCost != null ? <b>{money(b.unitCost)}</b> : <span className="pill warn">Sin costo</span>}</td>
                <td>{b.receivedAt ? fmtDate(b.receivedAt) : <span className="muted">—</span>}</td>
                <td>{b.expiresAt ? fmtDate(b.expiresAt) : <span className="muted">Sin vencimiento</span>}</td>
                <td><Pill value={s.tone} label={s.label} /></td>
                <td className="right"><div className="lt-acts">
                  {lotState(b, t) === 'expired' && can('inventory', 'create') && (confirmId === b.id
                    ? <span className="lt-conf" onClick={(e) => e.stopPropagation()}>¿Sacar {Number(b.quantity)} {product.unit}? <button className="btn sm danger" disabled={busyId === b.id} onClick={() => writeOff(b.id)}>Sí, dar de baja</button><button className="btn sm" onClick={() => setConfirmId('')}>No</button></span>
                    : <button className="btn sm danger" onClick={(e) => { e.stopPropagation(); setWErr(''); setConfirmId(b.id); }}>Dar de baja</button>)}
                  <button className="btn sm" onClick={(e) => { e.stopPropagation(); viewHistory(b.id); }}><Icon name="clock" size={14} /> Ver historial</button></div></td>
              </tr>); })}</tbody></table>
            {!lots.length && <Empty>Este producto aún no tiene lotes. Registra un ingreso para crear el primero.</Empty>}</div>
          {expiredQty > 0 && <div className="lt-warn"><Icon name="alerts" size={16} /> Hay {expiredQty} {product.unit} vencidos que siguen contando en la existencia física. Usa «Dar de baja» en cada lote vencido para sacarlos del stock.</div>}
          {wErr && <div className="lt-warn" style={{ color: 'var(--bad)' }}>{wErr}</div>}
          {lots.length > 0 && <div className="lt-sum">Existencia física: <b>{physical} {product.unit}</b> · Disponibles: <b>{avail} {product.unit}</b></div>}

          {cur && <div key={flash} ref={histRef} className={'card lt-hist' + (flash ? ' flash' : '')}>
            <div className="row" style={{ alignItems: 'center', gap: 8 }}><Icon name="layers" size={18} /><h3 style={{ margin: 0 }}>Historial del lote {cur.lotCode}</h3></div>
            <div className="muted small" style={{ marginBottom: 8 }}>{product.name} · movimientos vinculados automáticamente</div>
            {(() => { const f = fin[cur.id]; if (!f) return null; return (
              <div className="lt-fin">
                <div><span>Invertido</span><b>{f.invested > 0 ? money(f.invested) : '—'}</b><small>{cur.unitCost != null ? `${money(cur.unitCost)} por ${product.unit}` : 'sin costo registrado'}</small></div>
                <div><span>Vendido</span><b>{f.soldUnits > 0 ? money(f.soldAmount) : '—'}</b><small>{f.soldUnits > 0 ? `${f.soldUnits} ${product.unit}` : 'sin ventas'}</small></div>
                <div><span>Ganancia</span><b style={{ color: f.profit == null ? undefined : f.profit >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{f.profit == null ? '—' : (f.profit >= 0 ? '+ ' : '− ') + money(Math.abs(f.profit))}</b><small>{f.profit == null ? (cur.unitCost == null ? 'completa el costo del lote' : 'aún sin ventas') : 'vendido − costo'}</small></div>
                <div><span>Usado en sesiones</span><b>{f.usedUnits > 0 ? money(f.usedCost) : '—'}</b><small>{f.usedUnits > 0 ? `${f.usedUnits} ${product.unit}` : 'sin uso'}</small></div>
                <div><span>Pérdidas</span><b style={{ color: f.lossCost > 0 ? 'var(--bad)' : undefined }}>{f.lossUnits > 0 ? money(f.lossCost) : '—'}</b><small>{f.lossUnits > 0 ? `${f.lossUnits} ${product.unit} dados de baja` : 'ninguna'}</small></div>
              </div>); })()}
            {!moves ? <Empty>Cargando…</Empty> : lotHist.length ? <div className="table-wrap"><table className="t">
              <thead><tr><th>Fecha</th><th>Movimiento</th><th className="right">Cantidad</th><th className="right">Saldo</th><th>Motivo</th><th>Responsable</th></tr></thead>
              <tbody>{[...lotHist].reverse().map((m) => <tr key={m.id}><td className="nowrap">{fmtDateTime(m.createdAt)}</td><td>{mvPill(m)}</td><td className="right">{qty(m)}</td><td className="right">{m.balance} <span className="muted small">{product.unit}</span></td><td className="small">{m.reason}{m.sessionId ? ' (sesión)' : m.saleNoteId ? ' (venta)' : ''}{m.supplier && <div className="muted">Proveedor: {m.supplier}</div>}{m.type === 'in' && !m.sessionId && !m.saleNoteId && m.unitCost != null && <div className="muted">Costo: {money(m.unitCost)} c/u · total {money(Number(m.unitCost) * Number(m.quantity))}</div>}</td><td className="small">{m.userName ?? '—'}</td></tr>)}</tbody></table></div> : <Empty>Este lote no tiene movimientos</Empty>}
          </div>}
        </div>
      ) : (
        <div className="table-wrap" style={{ marginTop: 12 }}>{!moves ? <Empty>Cargando…</Empty> : allHist.length ? <table className="t">
          <thead><tr><th>Fecha</th><th>Lote</th><th>Movimiento</th><th className="right">Cantidad</th><th className="right">Saldo del lote</th><th>Motivo</th><th>Responsable</th></tr></thead>
          <tbody>{allHist.map((m) => <tr key={m.id}><td className="nowrap">{fmtDateTime(m.createdAt)}</td><td><b>{m.batch?.lotCode ?? '—'}</b></td><td>{mvPill(m)}</td><td className="right">{qty(m)}</td><td className="right">{m.balance}</td><td className="small">{m.reason}{m.sessionId ? ' (sesión)' : m.saleNoteId ? ' (venta)' : ''}</td><td className="small">{m.userName ?? '—'}</td></tr>)}</tbody></table> : <Empty>Sin movimientos</Empty>}</div>
      )}
      <div className="lt-foot">El stock se actualiza con cada movimiento registrado.</div>
    </div>
    <div className="lw-right" ref={panelRef}>{can('inventory', 'create') ? <MovePanel product={product} type={mvType} onType={setMvType} onDone={onChanged} /> : <div className="muted small" style={{ padding: 24 }}>No tienes permiso para registrar movimientos de inventario.</div>}</div>
    </div></div>
  );
}
