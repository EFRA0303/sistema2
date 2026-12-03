'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { assetUrl, useCompany } from '@/lib/company';
import { currencySymbol } from '@/lib/currency';
import { L, fmtDate, fmtDateTime, money, opts, todayStr , payOpts } from '@/lib/format';
import { drawReceipt, loadLogo, receiptPdf, receiptPng, saveBlob, saveCsv } from '@/lib/receipt';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { WhatsAppButton } from './WhatsAppButton';
import { formatPhone } from '@/lib/phone';
import { Select } from './Select';
import { Err, Modal, Pill } from './ui';

const monthStart = () => todayStr().slice(0, 8) + '01';
const rec = (n: any) => String(n ?? '').padStart(5, '0');
const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const dayLabel = (d: string) => `${DOW[new Date(d + 'T12:00:00').getDay()]} ${d.slice(8)}/${d.slice(5, 7)}`;
function useDebounced<T>(v: T, ms = 300) { const [x, setX] = useState(v); useEffect(() => { const t = setTimeout(() => setX(v), ms); return () => clearTimeout(t); }, [v, ms]); return x; }

function Kpi({ label, value, tone, hint }: { label: string; value: string; tone?: 'ok' | 'bad' | 'brand' | 'warn'; hint?: string }) {
  return <div className={'acc-kpi' + (tone ? ' ' + tone : '')}><span>{label}</span><b>{value}</b>{hint && <small>{hint}</small>}</div>;
}

/* ───────────── Recibo (vista previa + exportar) ───────────── */
export function ReceiptModal({ paymentId, onClose }: { paymentId: string; onClose: () => void }) {
  const { identity } = useCompany() as any;
  const [data, setData] = useState<any>(); const [src, setSrc] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const cv = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const r = await api(`/accounting/receipt/${paymentId}`);
        const logo = await loadLogo(identity?.hasLogo ? assetUrl('logo', identity.assetsVersion) : null);
        try { await (document as any).fonts?.ready; } catch { /* sin API de fuentes */ }
        const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || '#0f8f83';
        const canvas = drawReceipt(r, logo, brand);
        if (off) return; cv.current = canvas; setData(r); setSrc(canvas.toDataURL('image/png'));
      } catch (e: any) { if (!off) setErr(e.message || 'No se pudo generar el recibo'); }
    })();
    return () => { off = true; };
  }, [paymentId, identity]);
  const name = data ? `Recibo-${rec(data.receiptNumber)}-${String(data.patient).replace(/[^\p{L}\p{N}]+/gu, '_')}` : 'recibo';
  async function run(kind: 'png' | 'pdf' | 'share') {
    if (!cv.current) return; setBusy(kind); setErr('');
    try {
      if (kind === 'pdf') return saveBlob(await receiptPdf(cv.current), `${name}.pdf`);
      const png = await receiptPng(cv.current);
      if (kind === 'png') return saveBlob(png, `${name}.png`);
      const file = new File([png], `${name}.png`, { type: 'image/png' });
      await (navigator as any).share({ files: [file], title: `Recibo ${rec(data.receiptNumber)}`, text: `Recibo de pago N° ${rec(data.receiptNumber)} — ${data.company?.name ?? ''}` });
    } catch (e: any) { if (e?.name !== 'AbortError') setErr(e.message || 'No se pudo exportar'); } finally { setBusy(''); }
  }
  const canShare = typeof navigator !== 'undefined' && !!(navigator as any).canShare && (() => { try { return (navigator as any).canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] }); } catch { return false; } })();
  return (
    <Modal title={data ? `Recibo N° ${rec(data.receiptNumber)}` : 'Recibo de pago'} onClose={onClose}>
      <div className="stack">
        <Err msg={err} />
        <div className="rcp-view">{src ? <img src={src} alt={`Recibo de pago N° ${rec(data?.receiptNumber)}`} /> : !err && <div className="muted" style={{ padding: 40 }}>Generando recibo…</div>}</div>
        <div className="small muted">Descargue el recibo y envíelo al paciente como comprobante de su pago y seguimiento de sus sesiones.</div>
        <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose}>Cerrar</button>
          {canShare && <button className="btn" disabled={!src || !!busy} onClick={() => run('share')}>Compartir</button>}
          <button className="btn" disabled={!src || !!busy} onClick={() => run('pdf')}>{busy === 'pdf' ? 'Generando…' : 'Descargar PDF'}</button>
          <button className="btn primary" disabled={!src || !!busy} onClick={() => run('png')}>{busy === 'png' ? 'Generando…' : 'Descargar imagen'}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ───────────── Registrar un cobro sobre una operación ───────────── */
function PayModal({ row, onClose, onPaid }: { row: any; onClose: () => void; onPaid: (paymentId?: string) => void }) {
  const [amount, setAmount] = useState(String(row.balance)); const [method, setMethod] = useState('cash'); const [reference, setRef] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const note: any = await api(`/sales/${row.id}/payments`, { method: 'POST', body: { amount: Number(amount), method, reference: reference || undefined } });
      const last = [...(note?.payments ?? [])].sort((a: any, b: any) => (b.receiptNumber ?? 0) - (a.receiptNumber ?? 0))[0];
      onPaid(last?.id); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Registrar cobro · ${row.operation}`} onClose={onClose}>
      <form onSubmit={go} className="stack">
        <div className="pkt"><div><span>Paciente</span><b>{row.patient}</b></div><div><span>Servicio</span><b style={{ textAlign: 'right' }}>{row.concept}</b></div><div><span>Total</span><b>{money(row.total)}</b></div><div><span>Ya pagó</span><b>{money(row.paid)}</b></div><div className="tot"><span>Saldo pendiente</span><b>{money(row.balance)}</b></div></div>
        <div className="form">
          <div><label className="f req">Monto que paga hoy ({currencySymbol()})</label><input className="input" type="number" min="0.01" max={row.balance} step="0.01" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div><label className="f">Método de pago</label><Select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{payOpts().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></div>
          <div className="full"><label className="f">Referencia (opcional)</label><input className="input" placeholder="Ej. N.º de transacción del QR" value={reference} onChange={(e) => setRef(e.target.value)} /></div>
        </div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Cobrar y generar recibo</button></div>
      </form>
    </Modal>
  );
}

/* ───────────── INGRESOS ───────────── */
export function Income({ initialSearch = '' }: { initialSearch?: string }) {
  const [from, setFrom] = useState(initialSearch ? '' : monthStart()); const [to, setTo] = useState(initialSearch ? '' : todayStr()); const [method, setMethod] = useState(''); const [q, setQ] = useState(initialSearch);
  const [res, setRes] = useState<any>({ data: [], totals: { count: 0, amount: 0, byMethod: {} } }); const [err, setErr] = useState(''); const [receipt, setReceipt] = useState<string>();
  const dq = useDebounced(q);
  useEffect(() => { setErr(''); api('/accounting/income', { query: { from: from || undefined, to: to || undefined, method: method || undefined, search: dq || undefined } }).then(setRes).catch((e) => setErr(e.message)); }, [from, to, method, dq]);
  const t = res.totals;
  const csv = () => saveCsv(`Ingresos_${from || 'inicio'}_${to || todayStr()}.csv`, ['N° recibo', 'Fecha', 'Paciente', 'Servicio', 'Profesional', 'Precio total', 'Pagó', 'Método', 'Acumulado pagado', 'Pendiente', 'N° operación'],
    res.data.map((r: any) => [rec(r.receiptNumber), fmtDateTime(r.paidAt), r.patient, r.concept, r.professional ?? '', r.total, r.amount, L.method[r.method] ?? r.method, r.paidAccum, r.pending, r.operation]));
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="acc-kpis">
        <Kpi label="Total cobrado" value={money(t.amount)} tone="brand" hint={`${t.count} recibo(s)`} />
        <Kpi label="Efectivo" value={money(t.byMethod.cash ?? 0)} />
        <Kpi label="QR / Transferencia" value={money((t.byMethod.qr ?? 0) + (t.byMethod.transfer ?? 0))} />
        <Kpi label="Tarjeta / otros" value={money((t.byMethod.card ?? 0) + (t.byMethod.other ?? 0))} />
      </div>
      <div className="acc-bar">
        <label>Desde <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>Hasta <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <Select className="input" aria-label="Método" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Todos los métodos</option>{opts('method').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
        <input className="input grow" placeholder="Buscar paciente, N° de recibo u operación…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" onClick={csv} disabled={!res.data.length}>Exportar Excel</button>
      </div>
      <Err msg={err} />
      {!res.data.length ? <div className="card muted">No hay ingresos en ese período.</div> : (
        <div className="table-wrap"><table className="t acc-t"><thead><tr><th>N° recibo</th><th>Fecha</th><th>Paciente</th><th>Servicio</th><th>Profesional</th><th className="right">Precio total</th><th className="right">Pagó</th><th className="right">Acumulado</th><th className="right">Pendiente</th><th className="right">Recibo</th></tr></thead>
          <tbody>{res.data.map((r: any) => (
            <tr key={r.id} className={r.noteStatus === 'cancelled' ? 'acc-void' : ''}>
              <td className="nowrap"><b>{rec(r.receiptNumber)}</b><div className="small muted" title="N° de operación">{r.operation}</div></td><td className="nowrap">{fmtDate(r.paidAt)}<div className="small muted">{new Date(r.paidAt).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}</div></td>
              <td className="acc-pat"><Link href={`/patients/${r.patientId}`}>{r.patient}</Link><div className="small muted">{r.patientCode}</div></td>
              <td className="small acc-svc">{r.concept}</td><td className="small">{r.professional || <span className="muted">Por asignar</span>}</td>
              <td className="right nowrap">{money(r.total)}</td><td className="right nowrap"><b>{money(r.amount)}</b><div className="small muted">{L.method[r.method] ?? r.method}</div></td>
              <td className="right nowrap">{money(r.paidAccum)}</td><td className="right nowrap">{r.pending > 0.004 ? <span style={{ color: 'var(--bad)' }}>{money(r.pending)}</span> : <span style={{ color: 'var(--ok)' }}>Pagado</span>}</td>
              <td className="right"><button className="btn sm" title="Ver y descargar el recibo" onClick={() => setReceipt(r.id)}>Recibo</button></td>
            </tr>))}</tbody></table></div>
      )}
      {receipt && <ReceiptModal paymentId={receipt} onClose={() => setReceipt(undefined)} />}
    </div>
  );
}

/* ───────────── ESTADO DE CUENTAS ───────────── */
export function Accounts({ onReceipts }: { onReceipts: (operation: string) => void }) {
  const { can } = useAuth();
  const [status, setStatus] = useState('pending'); const [q, setQ] = useState(''); const dq = useDebounced(q);
  const [res, setRes] = useState<any>({ data: [], totals: { count: 0, total: 0, paid: 0, balance: 0, debtors: 0 } }); const [err, setErr] = useState('');
  const [pay, setPay] = useState<any>(); const [receipt, setReceipt] = useState<string>();
  const load = useCallback(() => { setErr(''); api('/accounting/accounts', { query: { status: status || undefined, search: dq || undefined } }).then(setRes).catch((e) => setErr(e.message)); }, [status, dq]);
  useEffect(() => { load(); }, [load]);
  const t = res.totals; const canPay = can('sales', 'edit');
  const csv = () => saveCsv('Estado_de_cuentas.csv', ['Paciente', 'Operación', 'Fecha', 'Servicio', 'Total', 'Pagado', 'Deuda', 'Último pago', 'Estado'],
    res.data.map((r: any) => [r.patient, r.operation, fmtDate(r.soldOn), r.concept, r.total, r.paid, r.balance, r.lastPaidAt ? fmtDate(r.lastPaidAt) : '', r.balance > 0 ? 'PENDIENTE' : 'PAGADO']));
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="acc-kpis">
        <Kpi label="Total vendido" value={money(t.total)} hint={`${t.count} operación(es)`} />
        <Kpi label="Cobrado" value={money(t.paid)} tone="ok" />
        <Kpi label="Por cobrar" value={money(t.balance)} tone={t.balance > 0 ? 'bad' : 'ok'} hint={t.debtors ? `${t.debtors} paciente(s) con deuda` : 'Sin deudas'} />
      </div>
      <div className="acc-bar">
        <div className="seg"><button className={status === 'pending' ? 'on' : ''} onClick={() => setStatus('pending')}>Pendientes</button><button className={status === 'paid' ? 'on' : ''} onClick={() => setStatus('paid')}>Pagados</button><button className={status === '' ? 'on' : ''} onClick={() => setStatus('')}>Todos</button></div>
        <input className="input grow" placeholder="Buscar paciente u operación…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" onClick={csv} disabled={!res.data.length}>Exportar Excel</button>
      </div>
      <Err msg={err} />
      {!res.data.length ? <div className="card muted">{status === 'pending' ? '✔ No hay cuentas pendientes de cobro.' : 'No hay operaciones.'}</div> : (
        <div className="table-wrap"><table className="t acc-t"><thead><tr><th>Paciente</th><th>Operación</th><th>Servicio</th><th className="right">Total</th><th className="right">Pagado</th><th className="right">Deuda</th><th>Último pago</th><th>Estado</th><th className="right">Acciones</th></tr></thead>
          <tbody>{res.data.map((r: any) => (
            <tr key={r.id}>
              <td className="acc-pat"><Link href={`/patients/${r.patientId}`}>{r.patient}</Link><div className="small muted">{r.patientCode}</div></td>
              <td className="nowrap">{r.operation}<div className="small muted">{fmtDate(r.soldOn)}</div></td><td className="small">{r.concept}</td>
              <td className="right nowrap">{money(r.total)}</td><td className="right nowrap">{money(r.paid)}</td><td className="right nowrap"><b style={{ color: r.balance > 0 ? 'var(--bad)' : 'inherit' }}>{money(r.balance)}</b></td>
              <td className="nowrap">{r.lastPaidAt ? fmtDate(r.lastPaidAt) : <span className="muted">Sin pagos</span>}</td>
              <td><Pill value={r.balance > 0 ? 'bad' : 'ok'} label={r.balance > 0 ? 'Pendiente' : 'Pagado'} /></td>
              <td className="right nowrap">{r.payments > 0 && <button className="btn sm" title="Ver los recibos de esta operación" onClick={() => onReceipts(r.operation)}>Recibos ({r.payments})</button>} {canPay && r.balance > 0 && <button className="btn sm primary" onClick={() => setPay(r)}>Cobrar</button>}</td>
            </tr>))}</tbody></table></div>
      )}
      {pay && <PayModal row={pay} onClose={() => setPay(undefined)} onPaid={(id) => { load(); if (id) setReceipt(id); }} />}
      {receipt && <ReceiptModal paymentId={receipt} onClose={() => setReceipt(undefined)} />}
    </div>
  );
}

/* ───────────── POR COBRAR (una fila por paciente) ───────────── */
const agoDays = (n: number) => (n <= 0 ? 'hoy' : n === 1 ? 'hace 1 día' : `hace ${n} días`);
/** Trae la lista de pacientes con saldo pendiente. `count` sirve para el contador de la pestaña. */
export function useReceivables(enabled = true) {
  const [res, setRes] = useState<any>({ data: [], totals: { debt: 0, patients: 0, operations: 0, over30: 0, over30Patients: 0, top: null } }); const [err, setErr] = useState('');
  const load = useCallback(() => { if (!enabled) return; setErr(''); api('/accounting/receivables').then(setRes).catch((e) => setErr(e.message)); }, [enabled]);
  useEffect(() => { load(); }, [load]);
  return { res, err, load, count: res.totals.patients as number };
}

export function Receivables({ state }: { state?: ReturnType<typeof useReceivables> }) {
  const { can } = useAuth(); const { identity } = useCompany() as any;
  const own = useReceivables(!state); const { res, err, load } = state ?? own;
  const [age, setAge] = useState<0 | 7 | 30>(0); const [q, setQ] = useState(''); const [sort, setSort] = useState('debt');
  const [open, setOpen] = useState<Record<string, boolean>>({}); const [pay, setPay] = useState<any>(); const [receipt, setReceipt] = useState<string>();
  const t = res.totals; const canPay = can('sales', 'edit');
  const norm = (x: string) => (x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const rows = (res.data as any[]).filter((g) => g.days > age || age === 0).filter((g) => { const k = norm(q.trim()); return !k || norm(`${g.patient} ${g.patientCode} ${g.phone ?? ''}`).includes(k) || String(g.phone ?? '').replace(/\D/g, '').includes(k.replace(/\D/g, '') || '§'); })
    .sort((x, y) => (sort === 'old' ? y.days - x.days : sort === 'name' ? x.patient.localeCompare(y.patient, 'es') : y.debt - x.debt));
  const csv = () => saveCsv('Por_cobrar.csv', ['Paciente', 'Código', 'Teléfono', 'Operación', 'Fecha', 'Servicio', 'Total', 'Pagado', 'Saldo', 'Días', 'Último pago'],
    rows.flatMap((g) => g.notes.map((n: any) => [g.patient, g.patientCode, g.phone ?? '', n.operation, fmtDate(n.soldOn), n.concept, n.total, n.paid, n.balance, n.days, n.lastPaidAt ? fmtDate(n.lastPaidAt) : ''])));
  const reminder = (g: any) => `Hola ${g.firstName}, le saludamos de ${identity?.name ?? 'nuestro spa'}. Le recordamos que tiene un saldo pendiente de ${money(g.debt)}. Cuando guste puede regularizarlo en recepción o por QR. ¡Muchas gracias!`;
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="acc-kpis">
        <Kpi label="Total por cobrar" value={money(t.debt)} tone={t.debt > 0 ? 'bad' : 'ok'} hint={`en ${t.operations} operación(es)`} />
        <Kpi label="Pacientes con deuda" value={String(t.patients)} tone="brand" />
        <Kpi label="Deuda de más de 30 días" value={money(t.over30)} tone={t.over30 > 0 ? 'warn' : 'ok'} hint={t.over30Patients ? `${t.over30Patients} paciente(s)` : 'Ninguna'} />
        <Kpi label="Mayor saldo" value={t.top ? money(t.top.debt) : '—'} hint={t.top?.patient} />
      </div>
      <div className="acc-bar">
        <div className="seg"><button className={age === 0 ? 'on' : ''} onClick={() => setAge(0)}>Todos</button><button className={age === 7 ? 'on' : ''} onClick={() => setAge(7)}>+7 días</button><button className={age === 30 ? 'on' : ''} onClick={() => setAge(30)}>+30 días</button></div>
        <input className="input grow" placeholder="Buscar paciente, código o teléfono…" aria-label="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="input" aria-label="Ordenar" value={sort} onChange={(e) => setSort(e.target.value)}><option value="debt">Ordenar por: Mayor deuda</option><option value="old">Ordenar por: Más antigua</option><option value="name">Ordenar por: Nombre</option></Select>
        <button className="btn" onClick={csv} disabled={!rows.length}>Exportar Excel</button>
      </div>
      <Err msg={err} />
      {!rows.length ? <div className="card muted">{res.data.length ? 'Ningún paciente coincide con el filtro.' : '✔ Ningún paciente tiene pagos pendientes.'}</div> : rows.map((g) => {
        const isOpen = !!open[g.patientId];
        return (
          <article key={g.patientId} className="rcv">
            <div className="rcv-row">
              <Avatar kind="patients" id={g.patientId} photoAt={g.photoAt} name={g.patient} size={44} />
              <div className="rcv-nm"><Link href={`/patients/${g.patientId}`}>{g.patient}</Link><span>{g.patientCode}{g.phone ? ` · ${formatPhone(g.phone)}` : ''}</span></div>
              <div className="rcv-c debt"><span>Debe</span><b>{money(g.debt)}</b></div>
              <div className="rcv-c"><span>Operaciones</span><b>{g.notes.length} pendiente{g.notes.length === 1 ? '' : 's'}</b></div>
              <div className="rcv-c"><span>Más antigua</span><b>{agoDays(g.days)}</b> <em className={'pill ' + (g.days > 30 ? 'bad' : g.days > 7 ? 'warn' : 'ok')}>{g.days > 30 ? '+30 días' : g.days > 7 ? '+7 días' : 'Reciente'}</em></div>
              <div className="rcv-act">
                <WhatsAppButton phone={g.phone} firstName={g.firstName} lastName={g.lastName} message={reminder(g)} />
                {canPay && <button className="btn primary" onClick={() => (g.notes.length === 1 ? setPay(g.notes[0]) : setOpen((o) => ({ ...o, [g.patientId]: true })))}>Cobrar</button>}
                <button className="btn" aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [g.patientId]: !isOpen }))}>{isOpen ? 'Ocultar ▴' : 'Ver detalle ▾'}</button>
              </div>
            </div>
            {isOpen && (
              <div className="rcv-det"><div className="table-wrap"><table className="t"><thead><tr><th>Operación</th><th>Fecha</th><th>Servicio</th><th className="right">Total</th><th className="right">Pagado</th><th className="right">Saldo</th><th>Último pago</th><th /></tr></thead>
                <tbody>{g.notes.map((n: any) => (
                  <tr key={n.id}><td className="nowrap"><b>{n.operation}</b></td><td className="nowrap">{fmtDate(n.soldOn)}<div className="small muted">{agoDays(n.days)}</div></td><td className="small">{n.concept}</td>
                    <td className="right nowrap">{money(n.total)}</td><td className="right nowrap">{money(n.paid)}</td><td className="right nowrap"><b style={{ color: 'var(--bad)' }}>{money(n.balance)}</b></td>
                    <td className="nowrap">{n.lastPaidAt ? fmtDate(n.lastPaidAt) : <span className="muted">Sin pagos</span>}</td>
                    <td className="right">{canPay && <button className="btn sm primary" onClick={() => setPay(n)}>Cobrar</button>}</td></tr>))}</tbody></table></div></div>
            )}
          </article>
        );
      })}
      {pay && <PayModal row={pay} onClose={() => setPay(undefined)} onPaid={(id) => { load(); if (id) setReceipt(id); }} />}
      {receipt && <ReceiptModal paymentId={receipt} onClose={() => setReceipt(undefined)} />}
    </div>
  );
}

/* ───────────── EGRESOS ───────────── */
function ExpenseForm({ initial, cats, onClose, onDone }: { initial?: any; cats: string[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<any>({ spentOn: initial?.spentOn ?? todayStr(), concept: initial?.concept ?? '', category: initial?.category ?? 'Insumos', supplier: initial?.supplier ?? '', method: initial?.method ?? 'cash', total: initial?.total ?? '', paid: initial ? initial.paid : '', notes: initial?.notes ?? '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const total = Number(f.total) || 0; const paid = f.paid === '' ? total : Number(f.paid) || 0;
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const body = { ...f, total, paid, supplier: f.supplier || null };
      if (initial) await api(`/expenses/${initial.id}`, { method: 'PATCH', body }); else await api('/expenses', { method: 'POST', body });
      onDone(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={initial ? `Editar egreso N° ${rec(initial.receiptNumber)}` : 'Registrar egreso'} onClose={onClose}>
      <form onSubmit={go} className="stack">
        <div className="form">
          <div><label className="f req">Fecha</label><input className="input" type="date" required value={f.spentOn} onChange={(e) => setF({ ...f, spentOn: e.target.value })} /></div>
          <div><label className="f req">Categoría</label><input className="input" list="acc-cats" required placeholder="Ej. Insumos" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /><datalist id="acc-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></div>
          <div className="full"><label className="f req">Concepto</label><input className="input" required autoFocus placeholder="Ej. 1 gel térmico / 1 gel criogénico" value={f.concept} onChange={(e) => setF({ ...f, concept: e.target.value })} /></div>
          <div><label className="f">Proveedor (opcional)</label><input className="input" placeholder="Ej. Entel" value={f.supplier ?? ''} onChange={(e) => setF({ ...f, supplier: e.target.value })} /></div>
          <div><label className="f">Forma de pago</label><Select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{payOpts().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></div>
          <div><label className="f req">Monto total ({currencySymbol()})</label><input className="input" type="number" min="0.01" step="0.01" required placeholder="Ej. 170" value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} /></div>
          <div><label className="f">Pago realizado ({currencySymbol()})</label><input className="input" type="number" min="0" step="0.01" max={total || undefined} placeholder={total ? `${total} (pagado completo)` : 'Igual al total'} value={f.paid} onChange={(e) => setF({ ...f, paid: e.target.value })} />
            <div className="small muted" style={{ marginTop: 4 }}>{total - paid > 0.004 ? <span style={{ color: 'var(--bad)' }}>Queda pendiente {money(total - paid)}</span> : 'Déjelo vacío si se pagó completo.'}</div></div>
          <div className="full"><label className="f">Notas</label><textarea className="input" value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        </div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Guardar</button></div>
      </form>
    </Modal>
  );
}

export function Expenses() {
  const { can } = useAuth();
  const [from, setFrom] = useState(monthStart()); const [to, setTo] = useState(todayStr()); const [cat, setCat] = useState(''); const [q, setQ] = useState(''); const dq = useDebounced(q);
  const [rows, setRows] = useState<any[]>([]); const [cats, setCats] = useState<string[]>([]); const [edit, setEdit] = useState<any>(); const [del, setDel] = useState<any>(); const [err, setErr] = useState('');
  const load = useCallback(() => {
    setErr(''); api('/expenses', { query: { from: from || undefined, to: to || undefined, category: cat || undefined, search: dq || undefined, limit: 1000 } }).then((r) => setRows(r.data)).catch((e) => setErr(e.message));
    api('/accounting/expense-categories').then(setCats).catch(() => {});
  }, [from, to, cat, dq]);
  useEffect(() => { load(); }, [load]);
  const sum = (k: string) => rows.reduce((a, r) => a + Number(r[k]), 0);
  const csv = () => saveCsv(`Egresos_${from || 'inicio'}_${to || todayStr()}.csv`, ['N° recibo', 'Fecha', 'Concepto', 'Categoría', 'Proveedor', 'Forma de pago', 'Monto total', 'Pago realizado', 'Pendiente'],
    rows.map((r) => [rec(r.receiptNumber), fmtDate(r.spentOn), r.concept, r.category, r.supplier ?? '', L.method[r.method] ?? r.method, r.total, r.paid, r.balance]));
  async function remove() { try { await api(`/expenses/${del.id}`, { method: 'DELETE' }); setDel(undefined); load(); } catch (e: any) { setErr(e.message); setDel(undefined); } }
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="acc-kpis">
        <Kpi label="Total de egresos" value={money(sum('total'))} hint={`${rows.length} registro(s)`} />
        <Kpi label="Pagado" value={money(sum('paid'))} tone="bad" />
        <Kpi label="Pendiente de pago" value={money(sum('balance'))} tone={sum('balance') > 0 ? 'warn' : 'ok'} />
      </div>
      <div className="acc-bar">
        <label>Desde <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>Hasta <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <Select className="input" aria-label="Categoría" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas las categorías</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <input className="input grow" placeholder="Buscar concepto o proveedor…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" onClick={csv} disabled={!rows.length}>Exportar Excel</button>
        {can('accounting', 'create') && <button className="btn primary" onClick={() => setEdit({})}>+ Registrar egreso</button>}
      </div>
      <Err msg={err} />
      {!rows.length ? <div className="card muted">No hay egresos en ese período.</div> : (
        <div className="table-wrap"><table className="t acc-t"><thead><tr><th>N° recibo</th><th>Fecha</th><th>Concepto</th><th>Categoría</th><th>Forma de pago</th><th className="right">Monto total</th><th className="right">Pago realizado</th><th className="right">Pendiente</th><th className="right">Acciones</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td className="nowrap"><b>{rec(r.receiptNumber)}</b></td><td className="nowrap">{fmtDate(r.spentOn)}</td><td>{r.concept}{r.supplier && <div className="small muted">{r.supplier}</div>}</td><td><span className="pill mute">{r.category}</span></td><td>{L.method[r.method] ?? r.method}</td>
              <td className="right nowrap">{money(r.total)}</td><td className="right nowrap">{money(r.paid)}</td><td className="right nowrap">{Number(r.balance) > 0 ? <b style={{ color: 'var(--bad)' }}>{money(r.balance)}</b> : money(0)}</td>
              <td className="right nowrap">{can('accounting', 'edit') && <button className="btn link icon-edit" title="Editar" aria-label="Editar" onClick={() => setEdit(r)}><Icon name="pencil" size={16} /></button>}{can('accounting', 'delete') && <button className="btn link icon-del" title="Eliminar" aria-label="Eliminar" onClick={() => setDel(r)}><Icon name="trash" size={16} /></button>}</td></tr>))}</tbody></table></div>
      )}
      {edit && <ExpenseForm initial={edit.id ? edit : undefined} cats={cats} onClose={() => setEdit(undefined)} onDone={load} />}
      {del && <Modal title="Eliminar egreso" onClose={() => setDel(undefined)}><div className="stack"><div>¿Eliminar el egreso N° <b>{rec(del.receiptNumber)}</b> «{del.concept}» por {money(del.total)}? Dejará de contarse en la caja.</div><div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => setDel(undefined)}>Cancelar</button><button className="btn danger" onClick={remove}>Eliminar</button></div></div></Modal>}
    </div>
  );
}

/* ───────────── RESUMEN / CAJA ───────────── */
export function Summary() {
  const [month, setMonth] = useState(todayStr().slice(0, 7)); const [all, setAll] = useState(false);
  const [s, setS] = useState<any>(); const [err, setErr] = useState('');
  useEffect(() => { if (!/^\d{4}-\d{2}$/.test(month)) return; setErr(''); api('/accounting/summary', { query: { month } }).then(setS).catch((e) => setErr(e.message)); }, [month]);
  const shift = (n: number) => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };
  const name = useMemo(() => { const [y, m] = month.split('-').map(Number); const t = new Date(y, m - 1, 1).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); }, [month]);
  if (!s) return <div className="stack"><Err msg={err} /><div className="card muted">Cargando…</div></div>;
  const t = s.totals; const days = all ? s.days : s.days.filter((d: any) => d.income || d.expense);
  const maxCat = Math.max(1, ...s.categories.map((c: any) => c.paid));
  const csv = () => saveCsv(`Caja_${month}.csv`, ['Fecha', 'Ingresos', 'Egresos', 'Ganancia del día', 'QR / Transferencia', 'Efectivo', 'Tarjeta / otros', 'Saldo acumulado'],
    s.days.map((d: any) => [fmtDate(d.day), d.income, d.expense, d.profit, d.qrIn, d.cashIn, d.otherIn, d.balance]));
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="acc-bar">
        <div className="row"><button className="btn sm" aria-label="Mes anterior" onClick={() => shift(-1)}>←</button><input className="input" type="month" aria-label="Mes" value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: 170 }} /><button className="btn sm" aria-label="Mes siguiente" onClick={() => shift(1)}>→</button></div>
        <b className="grow" style={{ fontSize: 17 }}>Resumen de {name}</b>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Ver todos los días</label>
        <button className="btn" onClick={csv}>Exportar Excel</button>
      </div>
      <Err msg={err} />
      <div className="acc-kpis five">
        <Kpi label="Saldo del mes anterior" value={money(t.opening)} hint="Lo que sobró antes de este mes" />
        <Kpi label="Ingresos" value={money(t.income)} tone="ok" hint={`Efectivo ${money(t.cashIn)} · QR/Transf. ${money(t.qrIn)}`} />
        <Kpi label="Egresos" value={money(t.expense)} tone="bad" />
        <Kpi label="Ganancia del mes" value={money(t.profit)} tone={t.profit >= 0 ? 'brand' : 'bad'} hint="Ingresos − egresos" />
        <Kpi label="Saldo final" value={money(t.closing)} tone="brand" hint="Saldo anterior + ganancia" />
      </div>
      <div className="acc-two">
        <div className="table-wrap"><table className="t acc-t"><thead><tr><th>Fecha</th><th className="right">Ingresos</th><th className="right">Egresos</th><th className="right">Ganancia del día</th><th className="right">QR / Transf.</th><th className="right">Efectivo</th><th className="right">Otros</th><th className="right">Saldo acumulado</th></tr></thead>
          <tbody>
            {!days.length && <tr><td colSpan={8} className="muted">Sin movimientos este mes. Marque «Ver todos los días» para ver el calendario completo.</td></tr>}
            {days.map((d: any) => (
              <tr key={d.day} className={d.day === todayStr() ? 'acc-today' : ''}><td className="nowrap">{dayLabel(d.day)}</td><td className="right nowrap">{d.income ? money(d.income) : '—'}</td><td className="right nowrap">{d.expense ? money(d.expense) : '—'}</td>
                <td className="right nowrap"><b style={{ color: d.profit < 0 ? 'var(--bad)' : d.profit > 0 ? 'var(--ok)' : 'inherit' }}>{d.income || d.expense ? money(d.profit) : '—'}</b></td>
                <td className="right nowrap">{d.qrIn ? money(d.qrIn) : '—'}</td><td className="right nowrap">{d.cashIn ? money(d.cashIn) : '—'}</td><td className="right nowrap">{d.otherIn ? money(d.otherIn) : '—'}</td><td className="right nowrap">{money(d.balance)}</td></tr>))}
          </tbody>
          <tfoot><tr><td><b>Total del mes</b></td><td className="right nowrap"><b>{money(t.income)}</b></td><td className="right nowrap"><b>{money(t.expense)}</b></td><td className="right nowrap"><b>{money(t.profit)}</b></td><td className="right nowrap"><b>{money(t.qrIn)}</b></td><td className="right nowrap"><b>{money(t.cashIn)}</b></td><td className="right nowrap"><b>{money(t.otherIn)}</b></td><td className="right nowrap"><b>{money(t.closing)}</b></td></tr></tfoot></table></div>
        <div className="acc-side">
          <div className="card"><h3 style={{ margin: '0 0 10px' }}>Egresos por categoría</h3>
            {!s.categories.length ? <div className="muted small">Sin egresos este mes.</div> : s.categories.map((c: any) => (
              <div key={c.category} className="acc-cat"><div><span>{c.category}</span><b>{money(c.paid)}</b></div><i><u style={{ width: `${(c.paid / maxCat) * 100}%` }} /></i></div>))}</div>
          <div className="card"><h3 style={{ margin: '0 0 10px' }}>Pendientes</h3>
            <div className="pkt"><div><span>Por cobrar a pacientes</span><b style={{ color: t.receivable > 0 ? 'var(--bad)' : 'inherit' }}>{money(t.receivable)}</b></div><div><span>Por pagar (egresos)</span><b style={{ color: t.payable > 0 ? 'var(--warn)' : 'inherit' }}>{money(t.payable)}</b></div></div>
            <div className="small muted" style={{ marginTop: 8 }}>Los ingresos se cuentan el día en que se recibe el pago; los egresos, por lo efectivamente pagado.</div></div>
        </div>
      </div>
    </div>
  );
}
