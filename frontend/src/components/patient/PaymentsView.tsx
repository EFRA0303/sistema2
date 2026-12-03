'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, money } from '@/lib/format';
import { purchaseIds } from '@/lib/purchaseIds';
import { Err, Pill } from '../ui';

const FILTERS: [string, string][] = [['all', 'Todos'], ['due', 'Por cobrar'], ['paid', 'Pagados'], ['cancelled', 'Anulados']];
const sesTxt = (s: any) => (s ? `Sesión ${s.number ?? '—'}${s.treatment ? ` · ${s.treatment}` : ''}` : '—');
type Line = { rid: string; number: string; paidAt: string; session: any; l: any };
type Grp = { key: string; title: string; order: number; pkg: boolean; note?: any; sales: any[]; lines: Line[] };

/** Pagos del paciente: por paquete (precio, abonado, saldo e historial «Pago N») o recibo por recibo */
export function PaymentsView({ patientId, refreshKey, onPay, onDetail, onAnnul, onNew, onReceipt, onCharge }: {
  patientId: string; refreshKey: unknown; onPay: (s: any) => void; onDetail: (id: string) => void; onAnnul: (s: any) => void; onNew: () => void; onReceipt: (id: string) => void; onCharge: (saleNoteId: string) => void;
}) {
  const { can } = useAuth();
  const [sales, setSales] = useState<any[]>([]); const [pts, setPts] = useState<any[]>([]); const [vals, setVals] = useState<any[]>([]); const [rcs, setRcs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true); const [err, setErr] = useState('');
  const [flt, setFlt] = useState('all'); const [mode, setMode] = useState<'pkg' | 'rec'>('pkg');
  const [open, setOpen] = useState<Record<string, boolean>>({}); const [menu, setMenu] = useState<{ s: any; top: number; right: number } | null>(null);

  useEffect(() => {
    Promise.all([
      api('/sales', { query: { patientId, limit: 500 } }),
      api('/sales/meta/receipts', { query: { patientId } }),
      can('patient-treatments', 'view') ? api('/patient-treatments', { query: { patientId, limit: 500 } }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      can('assessments', 'view') ? api('/assessments', { query: { patientId, limit: 500 } }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
    ]).then(([a, r, b, c]) => { setSales(a.data); setRcs(r.data); setPts(b.data); setVals(c.data); setErr(''); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [patientId, refreshKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!menu) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [menu]);

  const { groups, hidden } = useMemo(() => {
    const { byNote } = purchaseIds(pts);
    const hidden = new Set<string>();   // compras anuladas: no se muestran ni cuentan
    const valSales = new Set<string>(vals.map((v) => v.saleNoteId).filter(Boolean));
    const lines: Line[] = rcs.flatMap((r) => r.lines.map((l: any) => ({ rid: r.id, number: r.number, paidAt: r.paidAt, session: r.session, l })));
    const out = new Map<string, Grp>();
    for (const s of sales) {
      const p = byNote.get(s.id);
      if (p?.cancelled) { hidden.add(s.id); continue; }
      let key: string; let title: string; let order: number;
      if (p) { key = 'pk:' + p.id; title = `ID ${p.id} · ${p.name}`; order = 1000 + p.n; }
      else if (valSales.has(s.id) || /^valoraci[oó]n/i.test(s.concept ?? '')) { key = 'val'; title = 'Valoraciones'; order = 2; }
      else { key = 'prod'; title = 'Productos y otros'; order = 1; }
      if (!out.has(key)) out.set(key, { key, title, order, pkg: !!p, note: p ? s : undefined, sales: [], lines: [] });
      const g = out.get(key)!; g.sales.push(s);
      g.lines.push(...lines.filter((x) => x.l.saleNoteId === s.id));
    }
    for (const g of out.values()) g.lines.sort((a, b) => String(a.paidAt).localeCompare(String(b.paidAt)) || (a.l.order - b.l.order));
    return { groups: [...out.values()].sort((a, b) => b.order - a.order), hidden };
  }, [sales, pts, vals, rcs]);

  const shown = useMemo(() => sales.filter((s) => !hidden.has(s.id)), [sales, hidden]);
  const active = shown.filter((s) => s.status !== 'cancelled');
  const dueSales = active.filter((s) => Number(s.balance) > 0 && (s.paid > 0 || true));
  const dueTotal = dueSales.reduce((n, s) => n + Number(s.balance), 0);
  const nDuePk = groups.filter((g) => g.pkg && g.sales.some((s) => s.status !== 'cancelled' && Number(s.balance) > 0)).length;
  const gDue = (g: Grp) => g.sales.some((s) => s.status !== 'cancelled' && Number(s.balance) > 0);
  const gCancelled = (g: Grp) => g.sales.some((s) => s.status === 'cancelled');
  const gPass = (g: Grp) => flt === 'all' || (flt === 'due' ? gDue(g) : flt === 'paid' ? !gDue(g) && g.sales.some((s) => s.status !== 'cancelled') : gCancelled(g));
  const isOpen = (g: Grp, i: number) => open[g.key] ?? (i === 0 || g.key === 'prod');

  const visibleNotes = new Set(shown.map((s) => s.id)); const noteBy = new Map(sales.map((s) => [s.id, s]));
  const recRows = rcs.filter((r) => r.lines.some((l: any) => visibleNotes.has(l.saleNoteId))).filter((r) => {
    const ls = r.lines.filter((l: any) => visibleNotes.has(l.saleNoteId)); const due = ls.some((l: any) => Number(noteBy.get(l.saleNoteId)?.balance) > 0 && noteBy.get(l.saleNoteId)?.status !== 'cancelled');
    return flt === 'all' || (flt === 'due' ? due : flt === 'paid' ? !due : ls.some((l: any) => noteBy.get(l.saleNoteId)?.status === 'cancelled'));
  });

  // «Ver pagos» desde Tratamientos: abre la pestaña con ese paquete desplegado
  useEffect(() => {
    if (loading) return;
    const go = () => {
      const id = (window as any).__spaPayFocus as string | undefined; if (!id) return;
      const g = groups.find((x) => x.sales.some((s) => s.id === id)); if (!g) return;
      (window as any).__spaPayFocus = undefined; setFlt('all'); setMode('pkg'); setOpen((o) => ({ ...o, [g.key]: true }));
      setTimeout(() => document.querySelector(`[data-gk="${g.key}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
    };
    go(); window.addEventListener('pay-focus', go); return () => window.removeEventListener('pay-focus', go);
  }, [loading, groups]);

  if (loading) return <div className="empty">Cargando pagos…</div>;
  const canEdit = can('sales', 'edit');
  const vis = groups.filter(gPass);
  return (
    <div className="pg">
      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Pagos del paciente</h2>
        {can('sales', 'create') ? <button className="btn primary" onClick={onNew}>+ Nuevo recibo de pago</button> : null}
      </div>
      {err && <Err msg={err} />}
      <div className="pg-sum">
        <span>Saldo por cobrar:</span> <b className={dueTotal > 0 ? 'due' : ''}>{money(dueTotal)}</b>
        <i aria-hidden="true" />
        <span className="pg-sub">{nDuePk === 0 ? 'Sin paquetes con saldo' : `${nDuePk} ${nDuePk === 1 ? 'paquete con saldo' : 'paquetes con saldo'}`}</span>
      </div>
      <div className="pg-bar">
        <div className="pg-chips">{FILTERS.map(([k, l]) => <button key={k} type="button" className={'pg-chip' + (flt === k ? ' on' : '')} onClick={() => setFlt(k)}>{l}</button>)}</div>
        <div className="pg-seg" role="group" aria-label="Agrupar">
          <button type="button" className={mode === 'rec' ? 'on' : ''} onClick={() => setMode('rec')}>Por recibo</button>
          <button type="button" className={mode === 'pkg' ? 'on' : ''} onClick={() => setMode('pkg')}>Por paquete</button>
        </div>
      </div>

      {mode === 'rec' ? (
        recRows.length === 0 ? <div className="empty">{rcs.length ? 'Ningún recibo con ese filtro' : 'Sin recibos'}</div> : (
          <div className="pg-tbl" role="table">
            <div className="pg-r rc-r pg-h" role="row"><span>Recibo</span><span>Fecha</span><span>Concepto</span><span>Sesión</span><span className="pg-n">Total cobrado</span><span className="pg-a">Acciones</span></div>
            {recRows.map((r) => (
              <div key={r.id} className="pg-r rc-r" role="row">
                <span data-l="Recibo"><button type="button" className="pg-code" onClick={() => onReceipt(r.id)}>{r.number}</button></span>
                <span data-l="Fecha">{fmtDate(r.paidAt)}</span>
                <span data-l="Concepto" className="pg-c rc-con">{r.lines.map((l: any) => <div key={l.paymentId}>{l.concept}</div>)}</span>
                <span data-l="Sesión">{sesTxt(r.session)}</span>
                <span className="pg-n" data-l="Total cobrado"><b>{money(r.total)}</b></span>
                <span className="pg-a"><button type="button" className="btn link" onClick={() => onReceipt(r.id)}>Ver recibo</button></span>
              </div>))}
          </div>)
      ) : vis.length === 0 ? <div className="empty">{shown.length ? 'Ningún pago con ese filtro' : 'Sin pagos registrados'}</div> : (
        <div className="pg-tbl" role="table">
          {vis.map((g, i) => {
            const op = isOpen(g, i); const n = g.note; const due = gDue(g); const bal = g.sales.filter((s) => s.status !== 'cancelled').reduce((a, s) => a + Number(s.balance), 0);
            return (
              <div key={g.key} data-gk={g.key} className="pg-grp">
                <div className="pg-gw">
                  <button type="button" className="pg-gh" aria-expanded={op} onClick={() => setOpen((o) => ({ ...o, [g.key]: !op }))}>
                    <svg className={'pg-chev' + (op ? ' open' : '')} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
                    <b>{g.title}</b>
                    <span className="pg-gs">
                      {g.pkg && n && <span className="pk-st"><span>Precio <b>{money(n.total)}</b></span><span>Abonado <b>{money(n.paid)}</b></span><span>Saldo <b className={due ? 'due' : ''}>{money(n.balance)}</b></span></span>}
                      {!g.pkg && bal > 0 && <span className="pg-bal">Saldo: <b className="due">{money(bal)}</b></span>}
                      {!due && g.sales.some((x) => x.status !== 'cancelled') ? <Pill value="paid" label="Pagado" /> : null}
                    </span>
                  </button>
                  <span className="pg-gx">
                    {g.pkg && n && due && can('sales', 'create') && <button type="button" className="btn sm primary" onClick={() => onCharge(n.id)}>Abonar</button>}
                    {g.pkg && n && n.status !== 'cancelled' && <button type="button" className="ap-dots" aria-label="Más acciones de la compra" aria-haspopup="menu" onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ s: n, top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) }); }}>•••</button>}
                  </span>
                </div>
                {op && (g.pkg ? (
                  <>
                    <div className="pg-r pk-r pg-h" role="row"><span>Pago</span><span>Fecha</span><span>Sesión</span><span>Recibo</span><span className="pg-n">Monto aplicado</span><span className="pg-a" /></div>
                    {g.lines.length === 0 && <div className="pg-r"><span className="muted">Aún no hay pagos registrados para este paquete.</span></div>}
                    {g.lines.map((x) => (
                      <div key={x.l.paymentId} className="pg-r pk-r" role="row">
                        <span data-l="Pago"><b>Pago {x.l.order}</b></span>
                        <span data-l="Fecha">{fmtDate(x.paidAt)}</span>
                        <span data-l="Sesión">{sesTxt(x.session)}</span>
                        <span data-l="Recibo"><button type="button" className="pg-code" onClick={() => onReceipt(x.rid)}>{x.number}</button></span>
                        <span className="pg-n" data-l="Monto aplicado">{money(x.l.amount)}</span>
                        <span className="pg-a"><button type="button" className="btn link" onClick={() => onReceipt(x.rid)}>Ver recibo</button></span>
                      </div>))}
                  </>
                ) : (
                  <>
                    {g.lines.map((x) => (
                      <div key={x.l.paymentId} className="pg-r pk-r" role="row">
                        <span data-l="Concepto" className="pg-c"><b>{x.l.concept}</b></span>
                        <span data-l="Fecha">{fmtDate(x.paidAt)}</span>
                        <span data-l="Sesión">{sesTxt(x.session)}</span>
                        <span data-l="Recibo"><button type="button" className="pg-code" onClick={() => onReceipt(x.rid)}>{x.number}</button></span>
                        <span className="pg-n" data-l="Monto">{money(x.l.amount)}</span>
                        <span className="pg-a"><button type="button" className="btn link" onClick={() => onReceipt(x.rid)}>Ver recibo</button></span>
                      </div>))}
                    {g.sales.filter((s) => s.status !== 'cancelled' && Number(s.balance) > 0).map((s) => (
                      <div key={s.id} className="pg-r pk-r" role="row">
                        <span className="pg-c" data-l="Concepto"><b>{s.concept}</b></span><span data-l="Fecha">{fmtDate(s.soldOn)}</span><span>—</span><span>{s.number}</span>
                        <span className="pg-n due" data-l="Saldo">{money(s.balance)}</span>
                        <span className="pg-a">{canEdit && <button type="button" className="btn sm primary" onClick={() => onPay(s)}>Abonar</button>}</span>
                      </div>))}
                    {g.lines.length === 0 && !g.sales.some((s) => Number(s.balance) > 0) && <div className="pg-r"><span className="muted">Sin pagos registrados.</span></div>}
                  </>
                ))}
              </div>
            );
          })}
        </div>
      )}
      {menu && <>
        <div className="ap-back" onClick={() => setMenu(null)} />
        <div className="ap-pop" role="menu" style={{ top: Math.min(menu.top, window.innerHeight - 140), right: menu.right }} onClick={() => setMenu(null)}>
          <button type="button" className="btn link" onClick={() => onDetail(menu.s.id)}>Ver detalle de la compra</button>
          {canEdit && <button type="button" className="btn link" style={{ color: 'var(--bad)' }} onClick={() => onAnnul(menu.s)}>Anular compra</button>}
        </div>
      </>}
    </div>
  );
}
