'use client';
import { WhatsAppConfirm } from '../WhatsAppConfirm';
import { Icon } from '@/components/Icon';
import { ApptSlots } from '@/components/ApptSlots';
import { isLate, stLabel } from '@/lib/unclosed';
import { PackageItems, PackageTotals, pkgTotals, type PkgItem } from '@/components/PackageItems';
import { promoBadge, promoDiscount, promoWhyNot, type PromoCtx } from '@/lib/promo';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { L, fmtDate, fmtDateTime, fmtTime, isPartial, money, opts, todayStr, toLocalInput , payOpts } from '@/lib/format';
import { currencySymbol } from '@/lib/currency';
import { PHYSIO_FIELD } from '@/lib/patientFields';
import { CrudTable } from '../CrudTable';
import { PurchasesView } from './PurchasesView';
import { SessionsView } from './SessionsView';
import { AppointmentsView } from './AppointmentsView';
import { PaymentsView } from './PaymentsView';
import { ChargeModal } from './ChargeModal';
import { ReceiptDetail } from './ReceiptDetail';
import { ServiceCombo, type Item as SvcItem } from '@/components/ServicePicker';
import { AppointmentActions } from '../AppointmentActions';
import { Err, Modal, Pill, Progress } from '../ui';
import { NewSaleModal, PayModal, SaleDetail } from '../sales';
import type { TabProps } from './tabs1';
import { Select } from '@/components/Select';
import { PurchaseReceiptModal } from './PurchaseReceipt';

/* ───── Tratamientos (compra de tratamiento / paquete / promoción) ───── */
export function PurchaseModal({ patientId, onClose, onDone, preset }: { patientId: string; onClose: () => void; onDone: () => void; preset?: any }) {
  const [receiptId, setReceiptId] = useState<string | null>(null);
  // Paquete personalizado: código que se asignará al confirmar
  const [nextCode, setNextCode] = useState('');   // compra confirmada → comprobante
  const [kind, setKind] = useState<'package' | 'custom' | 'treatment'>('package');
  const [tr, setTr] = useState<any[]>([]); const [pk, setPk] = useState<any[]>([]); const [pr, setPr] = useState<any[]>([]);
  const [treatmentId, setTreatmentId] = useState(''); const [packageId, setPackageId] = useState(''); const [promotionId, setPromotionId] = useState('');
  const [sessions, setSessions] = useState(''); const [startDate, setStart] = useState(todayStr()); const [adv, setAdv] = useState('0'); const [method, setMethod] = useState('cash');
  // paquete personalizado: tratamientos y sesiones a medida del paciente
  const [cItems, setCItems] = useState<PkgItem[]>([{ treatmentId: '', sessions: 1 }]); const [cName, setCName] = useState(''); const [cPrice, setCPrice] = useState(''); const [cDays, setCDays] = useState('90');
  const { user: me } = useAuth(); const isAdmin = (me as any)?.role === 'Administrador'; const [reason, setReason] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/treatments', { query: { active: true, limit: 500 } }).then((r) => setTr(r.data));
    api('/packages', { query: { active: true, custom: false, limit: 500 } }).then((r) => setPk((cur) => [...r.data, ...cur.filter((x) => !r.data.some((y: any) => y.id === x.id))]));
    if (preset) { setPk([{ ...preset, name: String(preset.name).split(' · ')[0] }]); setKind('package'); setPackageId(preset.id); }
    api('/promotions', { query: { active: true, limit: 500 } }).then((r) => setPr(r.data.filter((p: any) => (!p.startsOn || p.startsOn <= todayStr()) && (!p.endsOn || p.endsOn >= todayStr()))));
  }, []);
  useEffect(() => { if (kind === 'custom' && !nextCode) api('/packages/match/next-code').then((r) => setNextCode(r.code)).catch(() => {}); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = tr.find((x) => x.id === treatmentId); const p = pk.find((x) => x.id === packageId); const promo = pr.find((x) => x.id === promotionId);
  const ct = pkgTotals(cItems, tr, cPrice); const pt = p ? pkgTotals(p.items, tr, p.price) : null;
  const nSes = Number(sessions) || 1;
  const base = kind === 'package' ? Number(p?.price ?? 0) : kind === 'custom' ? ct.price : Number(t?.price ?? 0) * nSes;
  const ctx: PromoCtx = kind === 'treatment' ? { kind, treatmentId: treatmentId || undefined, base, unitPrice: Number(t?.price ?? 0), sessions: nSes } : kind === 'package' ? { kind, packageId: packageId || undefined, base } : { kind, base };
  const why = promo ? promoWhyNot(promo, ctx) : null;
  const disc = promo && !why ? promoDiscount(promo, ctx) : 0;
  // El anticipo es obligatorio; si lo que se compra es 1 sola sesión, se paga el total
  const finalPrice = Math.max(0, base - disc);
  const totalSes = kind === 'package' ? (pt?.sessions ?? 0) : kind === 'custom' ? ct.sessions : nSes;
  const payAll = totalSes === 1 && finalPrice > 0;
  useEffect(() => { if (payAll) setAdv(String(Math.round(finalPrice * 100) / 100)); }, [payAll, finalPrice]);
  /** Parte de un paquete predefinido para ajustarlo al paciente (se pueden cambiar las sesiones y los tratamientos). */
  function customize() {
    if (!p) return;
    setCItems(p.items.map((i: any) => ({ treatmentId: i.treatmentId, sessions: Number(i.sessions) }))); setCName(`${p.name} (a medida)`); setCPrice(''); setCDays(String(p.validityDays ?? 90)); setKind('custom');
  }
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const list = cItems.filter((i) => i.treatmentId);
    if (kind === 'package' && !packageId) return setErr('Elija el tratamiento o paquete que adquiere el paciente.');
    if (kind === 'treatment' && !treatmentId) return setErr('Elija el tratamiento que adquiere el paciente.');
    if (kind === 'custom' && !list.length) return setErr('Agregue al menos un tratamiento al paquete personalizado.');
    if (finalPrice > 0.004 && !(Number(adv) > 0)) return setErr('Registre el anticipo para confirmar la compra: se paga por adelantado.');
    if (payAll && Number(adv) < finalPrice - 0.005) return setErr(`Un tratamiento de 1 sesión se paga completo (${money(finalPrice)}).`);
    setBusy(true);
    try {
      const common = { patientId, promotionId: promotionId && !why ? promotionId : undefined, startDate, advance: Number(adv) > 0 ? { amount: Number(adv), method } : undefined };
      const body = kind === 'package' ? { ...common, packageId }
        : kind === 'custom' ? { ...common, customItems: list, customName: cName.trim() || undefined, price: cPrice === '' ? undefined : Number(cPrice), validityDays: Number(cDays) || 90, discountReason: reason.trim() || undefined }
        : { ...common, treatmentId, sessions: sessions ? Number(sessions) : undefined };
      const res: any = await api('/patient-treatments/purchase', { method: 'POST', body });
      onDone();
      if (res?.saleNote?.id) setReceiptId(res.saleNote.id); else onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  const svcItems: SvcItem[] = [
    ...tr.map((x) => ({ key: `t:${x.id}`, group: 'Tratamientos sueltos', code: x.code ?? '', name: x.name, meta: `${x.durationMinutes} min · ${money(x.price)}/sesión`, label: `${x.name} · ${money(x.price)}/sesión` })),
    ...pk.filter((x) => x.items?.length).map((x) => ({ key: `p:${x.id}`, group: 'Paquetes', code: x.code ?? '', name: x.name, meta: `${x.items.reduce((n: number, i: any) => n + (Number(i.sessions) || 0), 0)} sesiones · ${money(x.price)}`, label: `${x.name} · ${money(x.price)}` })),
  ];
  function pickSvc(key: string) {
    const [k, id] = key.split(':'); setSessions('');
    if (k === 't') { setKind('treatment'); setTreatmentId(id); setPackageId(''); } else if (k === 'p') { setKind('package'); setPackageId(id); setTreatmentId(''); } else { setTreatmentId(''); setPackageId(''); }
  }
  if (receiptId) return <PurchaseReceiptModal saleNoteId={receiptId} fresh onClose={onClose} onView={() => {}} />;
  return (
    <Modal title="Nueva compra" onClose={onClose} wide>
      <form onSubmit={go} className="stack">
        {kind !== 'custom'
          ? <div><div className="row between wrap" style={{ marginBottom: 4 }}><label className="f req" style={{ margin: 0 }}>Servicio</label><button type="button" className="btn link" onClick={() => setKind('custom')}>+ Armar paquete personalizado</button></div>
              <ServiceCombo value={kind === 'package' ? (packageId ? `p:${packageId}` : '') : (treatmentId ? `t:${treatmentId}` : '')} items={svcItems} onPick={pickSvc} placeholder="Buscar tratamiento o paquete por nombre o código" /></div>
          : <div className="row between wrap pkt-bar"><span><b>Paquete personalizado · a la medida del paciente</b>{nextCode && <span className="pp-code" title="Código que se asignará al confirmar">{nextCode}</span>}</span><button type="button" className="btn sm" onClick={() => { setKind('package'); }}>← Buscar un servicio</button></div>}
        {kind === 'package' && p && (
          <div className="stack" style={{ gap: 10 }}>
            {p && pt && (
              <div className="pkt">
                {p.items.map((i: any) => { const x = tr.find((y) => y.id === i.treatmentId); return <div key={i.treatmentId}><span>{x?.name ?? '?'} × {i.sessions} sesiones</span><b>{money((Number(x?.price) || 0) * i.sessions)}</b></div>; })}
                {pt.saving > 0.004 && <div className="ok"><span>Ahorro del paquete ({pt.off} %)</span><b>− {money(pt.saving)}</b></div>}
                <div className="tot"><span>Precio del paquete · {pt.sessions} sesiones · {p.validityDays} días</span><b>{money(p.price)}</b></div>
                <div className="mut"><span>¿El paciente necesita otra cantidad de sesiones?</span><button type="button" className="btn sm" onClick={customize}>Personalizar este paquete</button></div>
              </div>
            )}
          </div>
        )}
        {kind === 'custom' && (
          <div className="stack" style={{ gap: 12 }}>
            <div className="form">
              <div><label className="f">Nombre del paquete <span className="muted">(opcional)</span></label><input className="input" placeholder={`Si lo deja vacío: Paquete Personalizado ${nextCode || 'PP-XXXX'}`} value={cName} onChange={(e) => setCName(e.target.value)} /></div>
              <div><label className="f">Vigencia (días)</label><input className="input" type="number" min="1" value={cDays} onChange={(e) => setCDays(e.target.value)} /></div>
            </div>
            <div><label className="f req">Tratamientos y sesiones (modificables)</label><PackageItems items={cItems} setItems={setCItems as any} treatments={tr} /></div>
            <div className="form">
              <div><label className="f">Precio del paquete ({currencySymbol()})</label><input className="input" type="number" min="0" step="0.01" placeholder={ct.sum ? `${ct.sum} (suma a precio suelto)` : 'Se calcula con los tratamientos'} value={cPrice} onChange={(e) => setCPrice(e.target.value)} />
                <div className="small muted" style={{ marginTop: 4 }}>Déjelo vacío para cobrar la suma. Escriba un monto menor para dar un precio especial.</div></div>
              <PackageTotals items={cItems} treatments={tr} price={cPrice} />
            </div>
            {ct.off > 30 && (isAdmin
              ? <div><label className="f req">Motivo del descuento ({ct.off} %, supera el 30 %)</label><input className="input" required placeholder="Ej. Cliente frecuente, cortesía de la casa" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
              : <div className="ss-warn">⚠ El descuento es de {ct.off} % y el máximo sin autorización es 30 %. Suba el precio o pida al administrador que registre esta compra.</div>)}
          </div>
        )}
        {kind === 'treatment' && t && (
          <div className="form">
            <div><label className="f">Precio por sesión</label><div className="input" style={{ opacity: .9 }}>{money(t?.price ?? 0)} · {t?.durationMinutes} min</div></div>
            <div><label className="f">N° de sesiones</label><input className="input" type="number" min="1" placeholder="1" value={sessions} onChange={(e) => setSessions(e.target.value)} /></div>
          </div>
        )}
        <div className="form">
          <div><label className="f">Promoción</label><Select className="input" value={promotionId} onChange={(e) => setPromotionId(e.target.value)}><option value="">Sin promoción</option>{pr.map((x) => { const no = promoWhyNot(x, ctx); return <option key={x.id} value={x.id} disabled={!!no && !(no || '').startsWith('El 2x1')}>{promoBadge(x)} · {x.name}{no ? ` — ${no}` : ''}</option>; })}</Select></div>
          <div><label className="f">Fecha de inicio</label><input className="input" type="date" value={startDate} onChange={(e) => setStart(e.target.value)} /></div>
          <div><label className="f req">Anticipo ({currencySymbol()})</label><input className="input" type="number" min="0" step="0.01" value={adv} readOnly={payAll} onChange={(e) => setAdv(e.target.value)} />{payAll && <small className="muted">Tratamiento de 1 sesión: se paga el total.</small>}</div>
          <div><label className="f">Método</label><Select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{payOpts().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></div>
        </div>
        <div className="buy-sum">
          {promo && (why
            ? <div className="buy-promo no">⚠ {promo.name}: {why}. No se aplicará.</div>
            : <div className="buy-promo">✔ Promoción aplicada: <b>{promo.name}</b></div>)}
          <div><span>Precio original</span><b>{money(base)}</b></div>
          {disc > 0 && <div className="d"><span>Descuento ({promoBadge(promo)})</span><b>− {money(disc)}</b></div>}
          <div className="f"><span>Precio final</span><b>{money(Math.max(0, base - disc))}</b></div>
          {Number(adv) > 0 && <div className="m"><span>Anticipo {money(Number(adv))} · Saldo pendiente</span><b>{money(Math.max(0, base - disc - Number(adv)))}</b></div>}
          <div className="small muted">Se generará el recibo de pago y los tratamientos del paciente con su saldo de sesiones.</div>
        </div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Confirmar compra</button></div>
      </form>
    </Modal>
  );
}

/** Ventana flotante para anular una compra: pide el motivo y explica qué pasa */
export function AnnulModal({ title, info, onClose, onConfirm }: { title: string; info: { text: string; warn?: boolean }[]; onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) { e.preventDefault(); const r = reason.trim(); if (!r) return setErr('Escriba el motivo de la anulación.'); setBusy(true); setErr(''); try { await onConfirm(r); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={go} className="stack pv-annul">
        {info.map((i, k) => <div key={k} className={'pv-ainfo' + (i.warn ? ' warn' : '')}>{i.text}</div>)}
        <div><label className="f req">Motivo de la anulación</label><textarea className="input" autoFocus required maxLength={300} placeholder="Ej. Se registró por error: el paciente no adquirió este paquete." value={reason} onChange={(e) => setReason(e.target.value)} /><small className="muted">Queda guardado junto a el recibo de pago.</small></div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Volver</button><button className="btn danger" disabled={busy || !reason.trim()}>Anular compra</button></div>
      </form>
    </Modal>
  );
}

export function TreatmentsTab({ patientId, data, reload }: TabProps) {
  const { can } = useAuth();
  const [buy, setBuy] = useState(false); const [rebuy, setRebuy] = useState<any>(); const [rk, setRk] = useState(0);
  const done = () => { setRk((x) => x + 1); reload(); };
  const [an, setAn] = useState<{ r: any; rl: () => void }>();
  const annul = (r: any, rl: () => void) => setAn({ r, rl });
  return (
    <>
      <PurchasesView patientId={patientId} patient={data?.patient ?? data} refreshKey={rk} onChange={reload} onNew={can('patient-treatments', 'create') ? () => setBuy(true) : undefined} onRebuy={can('patient-treatments', 'create') ? (pkg) => { setRebuy(pkg); setBuy(true); } : undefined} annul={annul} />
      {buy && <PurchaseModal patientId={patientId} preset={rebuy} onClose={() => { setBuy(false); setRebuy(undefined); }} onDone={done} />}
      {an && <AnnulModal title={`Anular compra · ${an.r.name ?? ''}`} onClose={() => setAn(undefined)}
        info={[{ text: 'Se anulan el recibo de pago y los tratamientos de esta compra. No se borra nada: el historial queda registrado y esta compra pasa a «Anuladas». No se puede deshacer.' },
          ...(an.r.usedSessions > 0 ? [{ text: `Ya tiene ${an.r.usedSessions} sesión(es) realizada(s): solo el administrador puede anularla y las sesiones realizadas se conservan.`, warn: true }] : []),
          { text: 'Si ya hubo pagos, el dinero debe devolverse o reasignarse aparte: el sistema no lo devuelve solo.', warn: true }]}
        onConfirm={async (reason) => { await api(`/sales/${an.r.saleNoteId}/cancel`, { method: 'PATCH', body: { reason } }); const f = an.rl; setAn(undefined); f(); done(); }} />}
    </>
  );
}

/* ───── Sesiones ───── */
/** Registro del trabajo de una sesión: qué se hizo, evolución y qué productos se aplicaron (queda en el historial del paciente). */
export { SessionModal } from '@/components/SessionForm';
import { SessionModal } from '@/components/SessionForm';

export function SessionsTab({ patientId, reload }: TabProps) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false); const [rk, setRk] = useState(0);
  const done = () => { setRk((x) => x + 1); reload(); };
  const [foc, setFoc] = useState<{ id: string; label: string } | null>(null);
  useEffect(() => {
    const go = () => { const f = (window as any).__spaFocus; if (f) setFoc({ ...f }); };
    go(); window.addEventListener('session-focus', go); return () => { window.removeEventListener('session-focus', go); (window as any).__spaFocus = null; };
  }, []);
  return (
    <>
      <div className="row between wrap" style={{ marginBottom: 12 }}><h2 style={{ margin: 0 }}>Sesiones</h2>{can('sessions', 'create') ? <button className="btn primary" onClick={() => setOpen(true)}>+ Registrar sesión</button> : null}</div>
      {foc && <div className="ss-foc"><button type="button" className="btn sm" onClick={() => { setFoc(null); window.dispatchEvent(new CustomEvent('patient-tab', { detail: 'treatments' })); }}>← Volver a Tratamientos</button><span>Mostrando: {foc.label}</span></div>}
      <SessionsView patientId={patientId} refreshKey={rk} focus={foc} onChange={reload} />
      {open && <SessionModal patientId={patientId} onClose={() => setOpen(false)} onDone={done} />}
    </>
  );
}

/* ───── Citas ───── */
export const APPT_FIELDS = [
  { name: 'patientId', label: 'Paciente', type: 'select' as const, required: true, createOnly: true, searchable: true, searchPlaceholder: 'Escriba el nombre o el número (ej. 6 → PAC-000006)…', optionsFrom: { endpoint: 'patients', label: (r: any) => `${r.code ? `${r.code} · ` : ''}${r.firstName} ${r.lastName}` } },
  { ...PHYSIO_FIELD, required: true },
  { name: 'treatmentId', label: 'Servicio', type: 'service' as const, required: true },
  { name: 'startsAt', label: 'Inicio', type: 'datetime' as const, required: true, hidden: true, requiredMsg: 'Elija el día y la hora de la cita en el calendario de disponibilidad.' },
  { name: 'endsAt', label: 'Fin', type: 'datetime' as const, hidden: true },
  { name: 'notes', label: 'Notas', type: 'textarea' as const, after: true },
];
export const apptColumns = (showPatient: boolean) => [
  { key: 'd', label: 'Fecha', render: (r: any) => <span className="nowrap">{fmtDate(r.startsAt)} {fmtTime(r.startsAt)}–{fmtTime(r.endsAt)}</span> },
  ...(showPatient ? [{ key: 'pt', label: 'Paciente', render: (r: any) => <Link href={`/patients/${r.patientId}`}>{r.patient?.firstName} {r.patient?.lastName}</Link> }] : []),
  { key: 't', label: 'Tratamiento', render: (r: any) => r.treatment?.name ?? '—' }, { key: 'ph', label: 'Fisioterapeuta', render: (r: any) => r.physiotherapist?.fullName },
  { key: 'status', label: 'Estado', render: (r: any) => <><Pill value={isLate(r) ? 'warn' : r.status} label={stLabel(r, L.appointment)} />{r.rescheduleCount > 0 && <span className="small muted"> · reprog. {r.rescheduleCount}x</span>}</> },
];
export function AppointmentsTab({ patientId, data, reload }: TabProps) {
  return <AppointmentsView patientId={patientId} refreshKey={data} onChange={reload} />;
}

/* ───── Cobros ───── */
export function PaymentsTab({ patientId, reload }: TabProps) {
  const [pay, setPay] = useState<any>(); const [an, setAn] = useState<{ r: any; rl: () => void }>(); const [detail, setDetail] = useState<string>(); const [neu, setNeu] = useState(false); const [rk, setRk] = useState(0); const [chg, setChg] = useState<{ note?: string } | null>(null); const [rc, setRc] = useState<string>();
  const done = () => { setRk((x) => x + 1); reload(); };
  return (
    <>
      <PaymentsView patientId={patientId} refreshKey={rk} onPay={setPay} onDetail={setDetail} onAnnul={(r) => setAn({ r, rl: () => {} })} onNew={() => setChg({})} onReceipt={setRc} onCharge={(n) => setChg({ note: n })} />
      {chg && <ChargeModal patientId={patientId} saleNoteId={chg.note} onClose={() => setChg(null)} onDone={(id) => { setChg(null); done(); setRc(id); }} />}
      {rc && <ReceiptDetail id={rc} onClose={() => setRc(undefined)} />}
      {an && <AnnulModal title={`Anular recibo ${an.r.number}`} onClose={() => setAn(undefined)}
        info={[{ text: 'Se anulan el recibo de pago y los tratamientos de esta compra. No se borra nada: queda registrada como anulada. No se puede deshacer.' },
          ...(Number(an.r.paid) > 0 ? [{ text: `Ya tiene pagos por ${money(an.r.paid)}: solo el administrador puede anularla y el dinero debe devolverse o reasignarse aparte.`, warn: true }] : [])]}
        onConfirm={async (reason) => { await api(`/sales/${an.r.id}/cancel`, { method: 'PATCH', body: { reason } }); const f = an.rl; setAn(undefined); f(); done(); }} />}
      {pay && <PayModal note={pay} onClose={() => setPay(undefined)} onDone={done} />}
      {detail && <SaleDetail id={detail} onClose={() => setDetail(undefined)} />}
      {neu && <NewSaleModal patientId={patientId} onClose={() => setNeu(false)} onDone={done} />}
    </>
  );
}
