'use client';
import { StatusMenu, ACTIVE_OPTS } from '@/components/StatusMenu';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CrudTable } from '@/components/CrudTable';
import { Avatar } from '@/components/Avatar';
import { currencySymbol } from '@/lib/currency';
import { Empty, Err, Modal, Pill, Tabs } from '@/components/ui';
import { L, fmtDate, fmtDateTime, money, todayStr } from '@/lib/format';
import { Select } from '@/components/Select';
import { Icon } from '@/components/Icon';
import { avatarUrl } from '@/components/Avatar';
import { ProductLots } from '@/components/ProductLots';

function Movements() {
  const [rows, setRows] = useState<any[]>();
  useEffect(() => { api('/inventory/movements', { query: { limit: 200 } }).then((r) => setRows(r.data)); }, []);
  if (!rows) return <Empty>Cargando…</Empty>;
  return (
    <div className="table-wrap"><table className="t"><thead><tr><th>Fecha</th><th>Producto</th><th>Lote</th><th>Tipo</th><th className="right">Cantidad</th><th>Motivo</th></tr></thead>
      <tbody>{rows.map((m) => <tr key={m.id}><td className="nowrap">{fmtDateTime(m.createdAt)}</td><td>{m.product?.name}</td><td>{m.batch?.lotCode ?? '—'}</td><td><Pill value={m.type === 'out' ? 'warn' : m.type === 'in' ? 'ok' : 'info'} label={L.move[m.type]} /></td><td className="right">{m.type === 'out' ? '-' : m.type === 'in' ? '+' : ''}{m.quantity}</td><td>{m.reason}{m.sessionId ? ' (sesión)' : ''}{m.supplier ? <div className="small muted">Proveedor: {m.supplier}</div> : null}</td></tr>)}</tbody></table>
      {!rows.length && <Empty>Sin movimientos</Empty>}</div>
  );
}

function Usage() {
  const [rows, setRows] = useState<any[]>(); const [days, setDays] = useState('30');
  useEffect(() => { setRows(undefined); api('/inventory/usage', { query: { from: new Date(Date.now() - Number(days) * 864e5).toISOString() } }).then((r) => setRows(r.data)); }, [days]);
  return (
    <div className="stack">
      <div className="row wrap" style={{ alignItems: 'center' }}>
        <span className="muted">Cuánto de cada producto usaron las fisioterapeutas en sesiones durante:</span>
        <Select className="input" style={{ width: 'auto', minWidth: 150 }} value={days} onChange={(e) => setDays(e.target.value)}>
          <option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option><option value="365">Último año</option>
        </Select>
      </div>
      {!rows ? <Empty>Cargando…</Empty> : !rows.length ? <Empty>Sin consumo registrado en este período</Empty> : (
        <div className="table-wrap"><table className="t"><thead><tr><th>Producto</th><th className="right">Total usado</th><th>Sesiones</th><th>Por fisioterapeuta</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.productId}><td><b>{r.name}</b></td><td className="right"><b>{r.total} {r.unit}</b></td><td>{r.sessions}</td>
              <td><div className="ss-prods">{r.byPhysio.map((p: any) => <span key={p.physiotherapistId} className="ss-chip">{p.name}: {p.qty} {r.unit} ({p.sessions} ses.)</span>)}</div></td></tr>
          ))}</tbody></table></div>
      )}
    </div>
  );
}

function CatToggle({ row, onDone, endpoint = 'product-categories' }: { row: any; onDone: () => void; endpoint?: string }) {
  const { can } = useAuth();
  return <StatusMenu endpoint={endpoint} row={row} field="active" options={ACTIVE_OPTS(endpoint === 'product-categories' ? 'Activa' : 'Activo', endpoint === 'product-categories' ? 'Inactiva' : 'Inactivo')} canEdit={can('inventory', 'edit')} onDone={onDone} />;
}

type Flt = '' | 'pro' | 'sale' | 'low' | 'exp';
export default function InventoryPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('products'); const [mvType, setMvType] = useState('in'); const [lots, setLots] = useState<any>(); const [rk, setRk] = useState(0);
  const [all, setAll] = useState<any[]>([]); const [stats, setStats] = useState<any>({ byProduct: {}, soldAmount: 0, soldUnits: 0, categories: [], profit: null });
  const [month, setMonth] = useState(todayStr().slice(0, 7));
  const [flt, setFlt] = useState<Flt>(''); const [cat, setCat] = useState('');
  const isCur = month === todayStr().slice(0, 7); const monthLabel = new Date(month + '-15T12:00:00').toLocaleDateString('es-BO', { month: 'long', year: 'numeric' });
  const t = todayStr(); const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  // Los indicadores salen de los mismos datos que la tabla y de los movimientos reales del mes
  useEffect(() => {
    api('/products', { query: { limit: 1000 } }).then((r) => setAll(r.data)).catch(() => {});
    api('/inventory/stats', { query: { month } }).then(setStats).catch(() => {});
  }, [rk, month]);
  const live = (r: any) => (r.batches || []).filter((b: any) => Number(b.quantity) > 0);
  const isLow = (r: any) => Number(r.currentStock) <= Number(r.minStock);
  const expired = (r: any) => live(r).some((b: any) => b.expiresAt && b.expiresAt < t);
  const expiring = (r: any) => live(r).some((b: any) => b.expiresAt && b.expiresAt >= t && b.expiresAt <= soon);
  const act = all.filter((r) => r.active);
  const n = { all: act.length, pro: act.filter((r) => !r.forSale).length, sale: act.filter((r) => r.forSale).length, low: act.filter(isLow).length, exp: act.filter((r) => expired(r) || expiring(r)).length, expired: act.filter(expired).length };
  const match = (r: any) => (flt === 'pro' ? !r.forSale : flt === 'sale' ? !!r.forSale : flt === 'low' ? isLow(r) : flt === 'exp' ? expired(r) || expiring(r) : true) && (!cat || r.categoryId === cat);
  const st = (r: any) => stats.byProduct?.[r.id] ?? { used: 0, sold: 0 };
  const chips: [Flt, string, number][] = [['', 'Todos', n.all], ['pro', 'Solo uso profesional', n.pro], ['sale', 'A la venta', n.sale], ['low', 'Stock bajo', n.low], ['exp', 'Por vencer o vencidos', n.exp]];
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Productos e inventario</h1><p>Cada producto indica si es solo para uso del profesional o si también se vende al paciente. Las sesiones y las ventas descuentan del lote que vence antes.</p></div></div>
      <Tabs tabs={[['products', 'Productos'], ['categories', 'Categorías'], ['usage', 'Consumo en sesiones'], ['moves', 'Movimientos']]} value={tab} onChange={setTab} />
      {tab === 'categories' ? (
        <CrudTable endpoint="product-categories" module="inventory" noun="categoría" addLabel="Nueva categoría" searchable allowDelete onChange={() => setRk((x) => x + 1)}
          fields={[{ name: 'name', label: 'Nombre', required: true, placeholder: 'Ej. Cremas' }, { name: 'description', label: 'Descripción', type: 'textarea', placeholder: 'Ej. Cremas y geles de uso corporal.' }]}
          columns={[{ key: 'code', label: 'Código', render: (r: any) => <span className="nowrap">{r.code ?? '—'}</span> }, { key: 'name', label: 'Categoría', render: (r: any) => <b>{r.name}</b> },
            { key: 'n', label: 'Productos', render: (r: any) => { const k = all.filter((p) => p.categoryId === r.id).length; return k ? <span>{k}</span> : <span className="muted">Ninguno</span>; } },
            { key: 'description', label: 'Descripción', render: (r: any) => <span className="small">{r.description}</span> }, { key: 'active', label: 'Estado', render: (r: any) => <CatToggle row={r} onDone={() => setRk((x) => x + 1)} /> }]} />
      ) : tab === 'moves' ? <Movements /> : tab === 'usage' ? <Usage /> : (
        <>
          <div className="acc-kpis">
            <div className="acc-kpi brand"><span>Productos activos</span><b>{n.all}</b><small>{n.pro} de uso profesional · {n.sale} a la venta</small></div>
            <div className={'acc-kpi ' + (n.low ? 'bad' : 'ok')}><span>Stock bajo o agotado</span><b>{n.low}</b><small>{n.low ? 'reponer pronto' : 'todo sobre el mínimo'}</small></div>
            <div className={'acc-kpi ' + (n.exp ? 'warn' : 'ok')}><span>Lotes vencidos o por vencer</span><b>{n.exp}</b><small>{n.exp ? `${n.expired} con lote vencido · el resto vence en 30 días` : 'ninguno en 30 días'}</small></div>
            <div className="acc-kpi"><span>Vendido {isCur ? 'este mes' : monthLabel}</span><b>{money(stats.soldAmount)}</b><small>{stats.soldUnits} unidad(es) a pacientes</small></div>
          </div>
          {stats.profit && <>
            <div className="row between wrap" style={{ marginTop: 4 }}>
              <div><b className="small" style={{ letterSpacing: '.04em' }}>RENTABILIDAD DEL MES</b> <span className="muted small">· se calcula con el costo de cada lote del que salió el producto</span></div>
              <input className="input" type="month" aria-label="Mes" style={{ width: 'auto' }} max={todayStr().slice(0, 7)} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            </div>
            <div className="acc-kpis">
              <div className="acc-kpi ok"><span>Ganancia en ventas</span><b style={{ color: stats.profit.salesProfit < 0 ? 'var(--bad)' : undefined }}>{money(stats.profit.salesProfit)}</b><small>{stats.profit.salesMargin != null ? `margen ${String(stats.profit.salesMargin).replace('.', ',')}% · costo de lo vendido ${money(stats.profit.soldCost)}` : 'sin ventas con costo conocido'}</small></div>
              <div className="acc-kpi"><span>Costo de insumos en sesiones</span><b>{money(stats.profit.sessionCost)}</b><small>{stats.profit.sessionProducts ? `lo que costó atender: ${stats.profit.sessionProducts} producto(s)` : 'sin consumo con costo'}</small></div>
              <div className="acc-kpi"><span>Valor del stock</span><b>{money(stats.profit.stockValue)}</b><small>a costo de cada lote{stats.profit.productsNoCost ? ` · ${stats.profit.productsNoCost} producto(s) sin costo` : ''}</small></div>
              <div className={'acc-kpi ' + (stats.profit.loss > 0 ? 'bad' : '')}><span>Pérdida por bajas</span><b>{money(stats.profit.loss)}</b><small>vencidos, mermas y ajustes{stats.profit.lossNoCost ? ` · ${stats.profit.lossNoCost} sin costo` : ''}</small></div>
            </div>
          </>}
          <div className="row between wrap">
            <div className="al-areas">{chips.map(([k, l, c]) => <button key={k} className={flt === k ? 'on' : ''} onClick={() => setFlt(k)}>{l} <em>{c}</em></button>)}</div>
            {stats.categories?.length > 0 && <Select className="input" style={{ width: 'auto', minWidth: 190 }} aria-label="Categoría" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Categoría: todas</option>{stats.categories.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
          </div>
          <CrudTable endpoint="products" module="inventory" noun="producto" addLabel="Nuevo producto" searchable refreshKey={rk} wide allowDelete rowFilter={match} onChange={() => setRk((x) => x + 1)}
            cards={{ key: 'prod', render: (r, h) => {
              const min = Number(r.minStock), cur = Number(r.currentStock), low = cur <= min; const pct = min > 0 ? Math.min(100, (cur / (min * 2)) * 100) : cur > 0 ? 100 : 0; const x = st(r); const img = avatarUrl('products', r.id, r.photoAt);
              return (
                <article className={'pkg-card' + (r.active ? '' : ' off')}>
                  <div className="pkg-cover">{img ? <img src={img} alt="" loading="lazy" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} /> : <Icon name="inventory" size={44} />}
                    <span className="pkg-code">{r.code ?? '—'}</span>
                    <span className="pkg-st"><CatToggle row={r} endpoint="products" onDone={() => setRk((x) => x + 1)} /></span></div>
                  <div className="pkg-body">
                    <h3>{r.name}{r.pendingReview && <span className="sf-pend" title="Lo creó una fisioterapeuta durante una sesión: complete stock, lote y categoría">pendiente de completar</span>}</h3>
                    <div className="small muted pkg-desc">{r.category?.name || 'Sin categoría'}</div>
                    <div className="pkg-price">{r.forSale ? <b>{money(r.salePrice)}</b> : <b className="muted" style={{ fontSize: 16 }}>No se vende</b>}<span style={r.forSale ? undefined : { background: 'var(--surface-soft)', color: 'var(--muted)' }}>{r.forSale ? (r.sessionUse !== false ? 'A la venta + sesiones' : 'A la venta') : 'Solo profesional'}</span></div>
                    <div className="inv-stk"><b style={{ color: low ? 'var(--bad)' : undefined }}>{cur} {r.unit}</b> <small>mín. {min}</small><i style={{ width: '100%' }}><u style={{ width: `${pct}%`, background: low ? 'var(--bad)' : 'var(--ok)' }} /></i></div>
                    <div className="pkg-inc"><div><Icon name="layers" size={15} /> Lotes:</div>
                      <ul>{live(r).length ? live(r).slice(0, 3).map((b: any) => <li key={b.id} className="small"><span className={'pill ' + (b.expiresAt && b.expiresAt < t ? 'bad' : b.expiresAt && b.expiresAt <= soon ? 'warn' : 'mute')}>{b.lotCode}</span> {b.quantity} · {b.expiresAt ? (b.expiresAt < t ? 'vencido ' : 'vence ') + fmtDate(b.expiresAt) : 'sin vencimiento'}</li>) : <li className="muted small">Sin existencias</li>}{live(r).length > 3 && <li className="muted small">+ {live(r).length - 3} lote(s) más</li>}</ul></div>
                    <div className="pkg-meta"><span><Icon name="clock" size={15} /> {x.used || x.sold ? [x.used > 0 && `${x.used} en sesiones`, x.sold > 0 && `${x.sold} vendido${x.sold === 1 ? '' : 's'}`].filter(Boolean).join(' · ') + (isCur ? ' este mes' : ` en ${monthLabel}`) : 'Sin movimiento ' + (isCur ? 'este mes' : `en ${monthLabel}`)}</span></div>
                    {(x.avgCost != null || x.profit != null || x.usedCost > 0) && <div className="pkg-meta"><span><Icon name="layers" size={15} /> {[x.avgCost != null && `Costo prom. ${money(x.avgCost)}`, r.forSale && x.avgCost != null && Number(r.salePrice) > 0 && `margen ${Math.round(((Number(r.salePrice) - x.avgCost) / Number(r.salePrice)) * 100)}%`, x.profit != null && `ganancia ${money(x.profit)}`, x.usedCost > 0 && `costo de uso ${money(x.usedCost)}`].filter(Boolean).join(' · ')}</span></div>}
                    <div className="pkg-btns"><button className="btn primary" onClick={() => setLots(r)}>Lotes e historial</button>{can('inventory', 'create') && <button className="btn" onClick={() => { setMvType('in'); setLots(r); }}>Entrada / salida</button>}{h.canEdit && <button className="btn" onClick={h.edit}><Icon name="pencil" size={16} /> Editar</button>}{h.canDel && <button className="btn danger" onClick={h.remove}><Icon name="trash" size={16} /> Eliminar</button>}</div>
                  </div>
                </article>); } }}
            fields={[{ name: 'photo', label: 'Imagen del producto', type: 'photo', avatar: 'products', full: true }, { name: 'name', label: 'Nombre', required: true, placeholder: 'Ej. Aceite de maderoterapia' }, { name: 'categoryId', label: 'Categoría', type: 'select', optionsFrom: { endpoint: 'product-categories', label: (c: any) => c.name, params: { active: true } }, help: 'Las categorías se crean en la pestaña «Categorías». El código del producto lo asigna el sistema.' }, { name: 'unit', label: 'Unidad', default: 'unidad', placeholder: 'Ej. frasco, ampolla, ml' }, { name: 'minStock', label: 'Stock mínimo', type: 'number', default: 0 },
              { name: 'usageMode', label: 'Se controla por', type: 'select', options: [{ value: 'partial', label: 'Consumo parcial (frasco, crema, gel, aceite)' }, { value: 'unit', label: 'Por unidad (parche, ampolla, aguja)' }], default: 'partial', help: 'Consumo parcial: en la sesión solo se marca que se usó. Por unidad: la fisioterapeuta indica cuántas gastó y se descuenta del stock.' },
              { name: 'sessionUse', label: 'Uso del profesional', type: 'checkbox', placeholder: 'Se usa en las sesiones (aparece al registrar una sesión)', default: true, full: true },
              { name: 'forSale', label: 'Venta al paciente', type: 'checkbox', placeholder: 'Producto a la venta (aparece en los recibos de pago y al vender durante la sesión)', full: true },
              { name: 'salePrice', label: `Precio de venta (${currencySymbol()})`, type: 'number', step: '0.01', placeholder: 'Ej. 85', help: 'Obligatorio si el producto está a la venta.' }]}
            columns={[
              { key: 'name', label: 'Producto', render: (r) => <div className="u-who"><Avatar kind="products" id={r.id} photoAt={r.photoAt} name={r.name} size={40} /><div><b>{r.name}{r.pendingReview && <span className="sf-pend">pendiente de completar</span>}</b><small>{[r.code, r.category?.name].filter(Boolean).join(' · ')}</small></div></div> },
              { key: 'use', label: 'Uso', render: (r) => <div className="row wrap" style={{ gap: 4 }}>{r.forSale && <span className="pill ok">A la venta</span>}{r.sessionUse !== false && <span className="pill info">{r.forSale ? 'Sesiones' : 'Solo profesional'}</span>}</div> },
              { key: 'sale', label: 'Precio venta', render: (r) => r.forSale ? <b>{money(r.salePrice)}</b> : <span className="muted">No se vende</span> },
              { key: 'cost', label: 'Costo prom.', render: (r) => { const x = st(r); return x.avgCost != null ? <b>{money(x.avgCost)}</b> : live(r).length ? <span className="pill warn">Sin costo</span> : <span className="muted">—</span>; } },
              { key: 'margin', label: 'Margen', render: (r) => { const x = st(r); const mg = r.forSale && x.avgCost != null && Number(r.salePrice) > 0 ? Math.round(((Number(r.salePrice) - x.avgCost) / Number(r.salePrice)) * 100) : null; return mg == null ? <span className="muted">—</span> : <b style={{ color: mg >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{mg}%</b>; } },
              { key: 'stock', label: 'Stock', render: (r) => { const min = Number(r.minStock), cur = Number(r.currentStock), low = cur <= min; const pct = min > 0 ? Math.min(100, (cur / (min * 2)) * 100) : cur > 0 ? 100 : 0;
                return <div className="inv-stk"><b style={{ color: low ? 'var(--bad)' : undefined }}>{cur} {r.unit}</b> <small>mín. {min}{live(r).length ? ` · ${live(r).length} lote${live(r).length === 1 ? '' : 's'}` : ''}</small><i><u style={{ width: `${pct}%`, background: low ? 'var(--bad)' : 'var(--ok)' }} /></i></div>; } },
              { key: 'month', label: isCur ? 'Este mes' : monthLabel, render: (r) => { const x = st(r); return x.used || x.sold ? <div className="small nowrap">{x.used > 0 && <div>{x.used} en sesiones</div>}{x.sold > 0 && <div>{x.sold} vendido{x.sold === 1 ? '' : 's'}</div>}</div> : <span className="muted small nowrap">Sin movimiento</span>; } },
              { key: 'gain', label: 'Ganancia / costo de uso', render: (r) => { const x = st(r); return x.profit != null ? <b style={{ color: x.profit >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{x.profit >= 0 ? '+ ' : '− '}{money(Math.abs(x.profit))}</b> : x.usedCost > 0 ? <span className="small nowrap muted">Costo de uso {money(x.usedCost)}</span> : <span className="muted small">—</span>; } },
            ]}
            rowActions={(r) => <div className="row" style={{ gap: 6 }}><button className="btn sm" onClick={() => setLots(r)}>Lotes</button>{can('inventory', 'create') && <button className="btn sm" onClick={() => { setMvType('in'); setLots(r); }}>Entrada / salida</button>}</div>} />
        </>
      )}
      {lots && <ProductLots product={all.find((p) => p.id === lots.id) ?? lots} initialType={mvType as any} onClose={() => setLots(undefined)} onChanged={() => setRk((x) => x + 1)} />}
    </div>
  );
}
