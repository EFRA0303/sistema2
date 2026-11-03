'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { L, fmtDate, fmtDateTime, fmtTime, money, opts, todayStr, toLocalInput } from '@/lib/format';
import { PHYSIO_FIELD } from '@/lib/patientFields';
import { CrudTable } from '../CrudTable';
import { AppointmentActions } from '../AppointmentActions';
import { Err, Modal, Pill, Progress } from '../ui';
import { NewSaleModal, PayModal, SaleDetail } from '../sales';
import type { TabProps } from './tabs1';

/* ───── Tratamientos (compra de tratamiento / paquete / promoción) ───── */
function PurchaseModal({ patientId, onClose, onDone }: { patientId: string; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<'treatment' | 'package'>('package');
  const [tr, setTr] = useState<any[]>([]); const [pk, setPk] = useState<any[]>([]); const [pr, setPr] = useState<any[]>([]);
  const [treatmentId, setTreatmentId] = useState(''); const [packageId, setPackageId] = useState(''); const [promotionId, setPromotionId] = useState('');
  const [sessions, setSessions] = useState(''); const [startDate, setStart] = useState(todayStr()); const [adv, setAdv] = useState('0'); const [method, setMethod] = useState('cash');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/treatments', { query: { active: true, limit: 500 } }).then((r) => setTr(r.data));
    api('/packages', { query: { active: true, limit: 500 } }).then((r) => setPk(r.data));
    api('/promotions', { query: { active: true, limit: 500 } }).then((r) => setPr(r.data.filter((p: any) => (!p.startsOn || p.startsOn <= todayStr()) && (!p.endsOn || p.endsOn >= todayStr()))));
  }, []);
  const t = tr.find((x) => x.id === treatmentId); const p = pk.find((x) => x.id === packageId); const promo = pr.find((x) => x.id === promotionId);
  const base = kind === 'package' ? Number(p?.price ?? 0) : Number(t?.price ?? 0) * (Number(sessions) || t?.sessions || 0);
  const disc = promo ? (base * Number(promo.discountPercent)) / 100 : 0;
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await api('/patient-treatments/purchase', { method: 'POST', body: { patientId, packageId: kind === 'package' ? packageId : undefined, treatmentId: kind === 'treatment' ? treatmentId : undefined, sessions: sessions ? Number(sessions) : undefined, promotionId: promotionId || undefined, startDate, advance: Number(adv) > 0 ? { amount: Number(adv), method } : undefined } });
      onDone(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Nueva compra de tratamiento" onClose={onClose}>
      <form onSubmit={go} className="stack">
        <div className="row"><label className="row"><input type="radio" checked={kind === 'package'} onChange={() => setKind('package')} /> Paquete</label><label className="row"><input type="radio" checked={kind === 'treatment'} onChange={() => setKind('treatment')} /> Tratamiento individual</label></div>
        <div className="form">
          {kind === 'package'
            ? <div className="full"><label className="f req">Paquete</label><select className="input" required value={packageId} onChange={(e) => setPackageId(e.target.value)}><option value="">— Seleccione —</option>{pk.map((x) => <option key={x.id} value={x.id}>{x.name} · {money(x.price)}</option>)}</select></div>
            : <>
              <div><label className="f req">Tratamiento</label><select className="input" required value={treatmentId} onChange={(e) => { setTreatmentId(e.target.value); setSessions(''); }}><option value="">— Seleccione —</option>{tr.map((x) => <option key={x.id} value={x.id}>{x.name} · {money(x.price)}/sesión</option>)}</select></div>
              <div><label className="f">N° de sesiones</label><input className="input" type="number" min="1" placeholder={t ? String(t.sessions) : ''} value={sessions} onChange={(e) => setSessions(e.target.value)} /></div>
            </>}
          <div><label className="f">Promoción</label><select className="input" value={promotionId} onChange={(e) => setPromotionId(e.target.value)}><option value="">Sin promoción</option>{pr.map((x) => <option key={x.id} value={x.id}>{x.name} (-{x.discountPercent}%)</option>)}</select></div>
          <div><label className="f">Fecha de inicio</label><input className="input" type="date" value={startDate} onChange={(e) => setStart(e.target.value)} /></div>
          <div><label className="f">Anticipo (Bs)</label><input className="input" type="number" min="0" step="0.01" value={adv} onChange={(e) => setAdv(e.target.value)} /></div>
          <div><label className="f">Método</label><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{opts('method').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
        </div>
        <div className="card" style={{ background: 'var(--sand)' }}>Precio {money(base)} · Descuento {money(disc)} · <b>Total {money(base - disc)}</b><div className="small muted">Se generará la nota de venta y los tratamientos del paciente con sus sesiones.</div></div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Confirmar compra</button></div>
      </form>
    </Modal>
  );
}

export function TreatmentsTab({ patientId, reload }: TabProps) {
  const { can } = useAuth();
  const [buy, setBuy] = useState(false); const [rk, setRk] = useState(0);
  const done = () => { setRk((x) => x + 1); reload(); };
  return (
    <>
      <CrudTable endpoint="patient-treatments" module="patient-treatments" query={{ patientId }} refreshKey={rk} hideAdd allowEdit={false} onChange={reload}
        extraHeader={can('patient-treatments', 'create') ? <button className="btn primary" onClick={() => setBuy(true)}>+ Nueva compra (tratamiento / paquete)</button> : null}
        columns={[
          { key: 't', label: 'Tratamiento', render: (r) => <><b>{r.treatment.name}</b>{r.package && <div className="small muted">Paquete: {r.package.name}</div>}{r.promotion && <div className="small muted">Promo: {r.promotion.name}</div>}</> },
          { key: 'p', label: 'Progreso', render: (r) => <div style={{ minWidth: 150 }}><Progress value={r.usedSessions} max={r.totalSessions} /><div className="small muted">{r.usedSessions} usadas · {r.totalSessions - r.usedSessions} pendientes</div></div> },
          { key: 'status', label: 'Estado', render: (r) => <Pill value={r.status} label={L.treatment[r.status]} /> },
          { key: 'startDate', label: 'Inicio', render: (r) => fmtDate(r.startDate) }, { key: 'expiresAt', label: 'Vence', render: (r) => fmtDate(r.expiresAt) },
          { key: 'price', label: 'Valor', right: true, render: (r) => (r.price != null ? money(r.price) : '—') },
        ]}
        rowActions={(r, rl) => can('patient-treatments', 'edit') && r.status !== 'finished' ? (
          r.status === 'suspended'
            ? <button className="btn link" onClick={async () => { await api(`/patient-treatments/${r.id}`, { method: 'PATCH', body: { status: r.usedSessions ? 'in_progress' : 'active' } }); rl(); }}>Reactivar</button>
            : <button className="btn link" onClick={async () => { if (confirm('¿Suspender este tratamiento?')) { await api(`/patient-treatments/${r.id}`, { method: 'PATCH', body: { status: 'suspended' } }); rl(); } }}>Suspender</button>
        ) : null} />
      {buy && <PurchaseModal patientId={patientId} onClose={() => setBuy(false)} onDone={done} />}
    </>
  );
}

/* ───── Sesiones ───── */
function SessionModal({ patientId, onClose, onDone }: { patientId: string; onClose: () => void; onDone: () => void }) {
  const { user } = useAuth();
  const [pts, setPts] = useState<any[]>([]); const [physios, setPhysios] = useState<any[]>([]); const [prods, setProds] = useState<any[]>([]); const [appts, setAppts] = useState<any[]>([]);
  const [f, setF] = useState<any>({ patientTreatmentId: '', physiotherapistId: '', sessionAt: toLocalInput(new Date()), appointmentId: '', observations: '', recommendations: '', evolution: '' });
  const [used, setUsed] = useState<{ productId: string; quantity: string }[]>([]);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/patient-treatments', { query: { patientId } }).then((r) => setPts(r.data.filter((x: any) => ['active', 'in_progress'].includes(x.status) && x.usedSessions < x.totalSessions)));
    api('/physiotherapists', { query: { active: true } }).then((r) => { setPhysios(r.data); const me = r.data.find((x: any) => x.userId === user?.id); if (me) setF((s: any) => ({ ...s, physiotherapistId: me.id })); });
    api('/products', { query: { active: true, limit: 500 } }).then((r) => setProds(r.data)).catch(() => {});
    api('/appointments', { query: { patientId, limit: 50 } }).then((r) => setAppts(r.data.filter((a: any) => ['scheduled', 'confirmed'].includes(a.status)))).catch(() => {});
  }, [patientId, user]);
  const set = (k: string, v: any) => setF((s: any) => ({ ...s, [k]: v }));
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await api('/sessions', { method: 'POST', body: { ...f, patientId, sessionAt: new Date(f.sessionAt).toISOString(), patientTreatmentId: f.patientTreatmentId || undefined, appointmentId: f.appointmentId || undefined, products: used.filter((u) => u.productId && Number(u.quantity) > 0).map((u) => ({ productId: u.productId, quantity: Number(u.quantity) })) } });
      onDone(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Registrar sesión" onClose={onClose} wide>
      <form onSubmit={go} className="stack">
        <div className="form">
          <div><label className="f req">Tratamiento del paciente</label>
            <select className="input" required value={f.patientTreatmentId} onChange={(e) => set('patientTreatmentId', e.target.value)}><option value="">— Seleccione —</option>{pts.map((x) => <option key={x.id} value={x.id}>{x.treatment.name} ({x.usedSessions + 1} de {x.totalSessions})</option>)}</select>
            {!pts.length && <div className="small" style={{ color: 'var(--warn)' }}>No hay tratamientos con sesiones disponibles. Registre una compra primero.</div>}</div>
          <div><label className="f req">Fisioterapeuta responsable</label><select className="input" required value={f.physiotherapistId} onChange={(e) => set('physiotherapistId', e.target.value)}><option value="">— Seleccione —</option>{physios.map((x) => <option key={x.id} value={x.id}>{x.fullName}</option>)}</select></div>
          <div><label className="f req">Fecha y hora</label><input className="input" type="datetime-local" required value={f.sessionAt} onChange={(e) => set('sessionAt', e.target.value)} /></div>
          <div><label className="f">Cita asociada (se marca como asistida)</label><select className="input" value={f.appointmentId} onChange={(e) => set('appointmentId', e.target.value)}><option value="">— Ninguna —</option>{appts.map((a) => <option key={a.id} value={a.id}>{fmtDateTime(a.startsAt)} · {a.treatment?.name ?? 'Cita'}</option>)}</select></div>
          <div className="full"><label className="f">Observaciones</label><textarea className="input" value={f.observations} onChange={(e) => set('observations', e.target.value)} /></div>
          <div><label className="f">Evolución observada</label><textarea className="input" value={f.evolution} onChange={(e) => set('evolution', e.target.value)} /></div>
          <div><label className="f">Recomendaciones</label><textarea className="input" value={f.recommendations} onChange={(e) => set('recommendations', e.target.value)} /></div>
        </div>
        {prods.length > 0 && (
          <div><label className="f">Productos utilizados (se descuentan del inventario automáticamente, lote que vence primero)</label>
            {used.map((u, k) => (
              <div key={k} className="row" style={{ marginBottom: 6 }}>
                <select className="input" value={u.productId} onChange={(e) => setUsed((x) => x.map((y, i) => (i === k ? { ...y, productId: e.target.value } : y)))}><option value="">— Producto —</option>{prods.map((p) => <option key={p.id} value={p.id}>{p.name} (stock {p.currentStock} {p.unit})</option>)}</select>
                <input className="input" style={{ width: 100 }} type="number" min="0" step="0.01" placeholder="Cant." value={u.quantity} onChange={(e) => setUsed((x) => x.map((y, i) => (i === k ? { ...y, quantity: e.target.value } : y)))} />
                <button type="button" className="btn link" onClick={() => setUsed((x) => x.filter((_, i) => i !== k))}>✕</button>
              </div>
            ))}
            <button type="button" className="btn sm" onClick={() => setUsed((x) => [...x, { productId: '', quantity: '1' }])}>+ Agregar producto</button></div>
        )}
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy || !pts.length}>Registrar sesión</button></div>
      </form>
    </Modal>
  );
}

export function SessionsTab({ patientId, reload }: TabProps) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false); const [rk, setRk] = useState(0);
  const done = () => { setRk((x) => x + 1); reload(); };
  return (
    <>
      <CrudTable endpoint="sessions" module="sessions" query={{ patientId }} refreshKey={rk} hideAdd onChange={reload} wide noun="sesión"
        extraHeader={can('sessions', 'create') ? <button className="btn primary" onClick={() => setOpen(true)}>+ Registrar sesión</button> : null}
        fields={[{ name: 'observations', label: 'Observaciones', type: 'textarea' }, { name: 'evolution', label: 'Evolución observada', type: 'textarea' }, { name: 'recommendations', label: 'Recomendaciones', type: 'textarea' }]}
        columns={[
          { key: 'sessionAt', label: 'Fecha', render: (r) => <span className="nowrap">{fmtDateTime(r.sessionAt)}</span> },
          { key: 't', label: 'Tratamiento', render: (r) => <>{r.treatment?.name}{r.sessionNumber ? <span className="muted"> · sesión {r.sessionNumber}</span> : ''}</> },
          { key: 'p', label: 'Fisioterapeuta', render: (r) => r.physiotherapist?.fullName },
          { key: 'o', label: 'Observaciones / evolución', render: (r) => <>{r.observations}{r.evolution && <div className="small muted">Evolución: {r.evolution}</div>}{r.recommendations && <div className="small muted">Recom.: {r.recommendations}</div>}</> },
          { key: 'pr', label: 'Productos', render: (r) => (r.products?.length ? r.products.map((p: any) => `${p.product?.name} ×${p.quantity}`).join(', ') : '—') },
        ]}
        rowActions={(r, rl) => can('sessions', 'delete') ? <button className="btn link" style={{ color: 'var(--bad)' }} onClick={async () => { if (confirm('¿Anular esta sesión? Se devuelve al paquete y se repone el inventario.')) { await api(`/sessions/${r.id}`, { method: 'DELETE' }); rl(); } }}>Anular</button> : null} />
      {open && <SessionModal patientId={patientId} onClose={() => setOpen(false)} onDone={done} />}
    </>
  );
}

/* ───── Citas ───── */
export const APPT_FIELDS = [
  { name: 'patientId', label: 'Paciente', type: 'select' as const, required: true, createOnly: true, optionsFrom: { endpoint: 'patients', label: (r: any) => `${r.firstName} ${r.lastName}` } },
  { ...PHYSIO_FIELD, required: true },
  { name: 'treatmentId', label: 'Tratamiento', type: 'select' as const, optionsFrom: { endpoint: 'treatments', label: (r: any) => `${r.name} (${r.durationMinutes} min)` } },
  { name: 'startsAt', label: 'Inicio', type: 'datetime' as const, required: true },
  { name: 'endsAt', label: 'Fin', type: 'datetime' as const, help: 'Vacío = según duración del tratamiento' },
  { name: 'notes', label: 'Notas', type: 'textarea' as const },
];
export const apptColumns = (showPatient: boolean) => [
  { key: 'd', label: 'Fecha', render: (r: any) => <span className="nowrap">{fmtDate(r.startsAt)} {fmtTime(r.startsAt)}–{fmtTime(r.endsAt)}</span> },
  ...(showPatient ? [{ key: 'pt', label: 'Paciente', render: (r: any) => <Link href={`/patients/${r.patientId}`}>{r.patient?.firstName} {r.patient?.lastName}</Link> }] : []),
  { key: 't', label: 'Tratamiento', render: (r: any) => r.treatment?.name ?? '—' }, { key: 'ph', label: 'Fisioterapeuta', render: (r: any) => r.physiotherapist?.fullName },
  { key: 'status', label: 'Estado', render: (r: any) => <><Pill value={r.status} label={L.appointment[r.status]} />{r.rescheduleCount > 0 && <span className="small muted"> · reprog. {r.rescheduleCount}x</span>}</> },
];
export function AppointmentsTab({ patientId, reload }: TabProps) {
  const [rk, setRk] = useState(0);
  return (
    <CrudTable endpoint="appointments" module="appointments" noun="cita" addLabel="Agendar cita" query={{ patientId }} fixed={{ patientId }} refreshKey={rk} onChange={() => { setRk((x) => x + 1); reload(); }}
      fields={APPT_FIELDS.filter((f) => f.name !== 'patientId')} columns={apptColumns(false)} rowActions={(r, rl) => <AppointmentActions row={r} reload={rl} />} emptyText="Sin citas" />
  );
}

/* ───── Cobros ───── */
export function PaymentsTab({ patientId, reload }: TabProps) {
  const { can } = useAuth();
  const [pay, setPay] = useState<any>(); const [detail, setDetail] = useState<string>(); const [neu, setNeu] = useState(false); const [rk, setRk] = useState(0);
  const done = () => { setRk((x) => x + 1); reload(); };
  return (
    <>
      <CrudTable endpoint="sales" module="sales" query={{ patientId }} refreshKey={rk} hideAdd allowEdit={false} onChange={reload}
        extraHeader={can('sales', 'create') ? <button className="btn primary" onClick={() => setNeu(true)}>+ Nueva nota de venta</button> : null}
        columns={[
          { key: 'number', label: 'Nota', render: (r) => <b>{r.number}</b> }, { key: 'soldOn', label: 'Fecha', render: (r) => fmtDate(r.soldOn) }, { key: 'concept', label: 'Concepto' },
          { key: 'total', label: 'Total', right: true, render: (r) => money(r.total) }, { key: 'paid', label: 'Pagado', right: true, render: (r) => money(r.paid) },
          { key: 'balance', label: 'Saldo', right: true, render: (r) => <b style={{ color: r.balance > 0 && r.status !== 'cancelled' ? 'var(--warn)' : undefined }}>{money(r.balance)}</b> },
          { key: 'status', label: 'Estado', render: (r) => <Pill value={r.status} label={L.sale[r.status]} /> },
        ]}
        rowActions={(r, rl) => (<>
          {['pending', 'partial'].includes(r.status) && can('sales', 'edit') && <button className="btn link" onClick={() => setPay(r)}>Cobrar</button>}
          <button className="btn link" onClick={() => setDetail(r.id)}>Detalle</button>
          {r.status !== 'cancelled' && can('sales', 'authorize') && <button className="btn link" style={{ color: 'var(--bad)' }} onClick={async () => { const reason = prompt('Motivo de anulación:'); if (reason) { try { await api(`/sales/${r.id}/cancel`, { method: 'PATCH', body: { reason } }); rl(); } catch (e: any) { alert(e.message); } } }}>Anular</button>}
        </>)} />
      {pay && <PayModal note={pay} onClose={() => setPay(undefined)} onDone={done} />}
      {detail && <SaleDetail id={detail} onClose={() => setDetail(undefined)} />}
      {neu && <NewSaleModal patientId={patientId} onClose={() => setNeu(false)} onDone={done} />}
    </>
  );
}
