'use client';
import { promoBadge } from '@/lib/promo';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { fmtDateTime, money, todayStr } from '@/lib/format';
import { Err } from '@/components/ui';

function Wizard() {
  const router = useRouter(); const qs = useSearchParams();
  const [cat, setCat] = useState<any>(); const [err, setErr] = useState('');
  const [kind, setKind] = useState<'t' | 'p' | 'r'>(qs.get('promo') ? 'r' : 't');
  const [pkgId, setPkgId] = useState(''); const [promoId, setPromoId] = useState(qs.get('promo') ?? '');
  const [tid, setTid] = useState(''); const [date, setDate] = useState(''); const [slots, setSlots] = useState<any[] | null>(null);
  const [time, setTime] = useState(''); const [notes, setNotes] = useState(''); const [busy, setBusy] = useState(false); const [done, setDone] = useState<any>();

  useEffect(() => { api('/portal/catalog').then(setCat).catch((e) => setErr(e.message)); }, []);
  const pkg = cat?.packages.find((p: any) => p.id === pkgId);
  const promo = cat?.promotions.find((p: any) => p.id === promoId);
  const options = useMemo(() => kind === 'p' && pkg ? pkg.items.map((i: any) => ({ id: i.treatmentId, name: i.name })) : (cat?.treatments ?? []), [kind, pkg, cat]);
  const treatment = cat?.treatments.find((t: any) => t.id === tid);
  useEffect(() => {
    setTime(''); setSlots(null);
    if (!tid || !date) return;
    api('/portal/slots', { query: { treatmentId: tid, date } }).then((r) => setSlots(r.slots)).catch((e) => { setSlots([]); setErr(e.message); });
  }, [tid, date]);

  const step = !tid ? 1 : !date || !time ? 2 : 3;
  async function confirm() {
    setBusy(true); setErr('');
    try { setDone(await api('/portal/appointments', { method: 'POST', body: { treatmentId: tid, date, time, notes, packageId: kind === 'p' ? pkgId : undefined, promotionId: kind === 'r' ? promoId : undefined } })); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  if (done) return (
    <div className="card stack" style={{ textAlign: 'center' }}>
      <h1>¡Cita reservada!</h1>
      <div>{done.treatment} · {fmtDateTime(done.startsAt)}</div>
      <div className="muted">Con {done.physiotherapist}. El spa podrá confirmarla por WhatsApp.</div>
      <div><Link className="btn primary" href="/portal">Ir a mis citas</Link></div>
    </div>
  );
  if (!cat) return <div className="empty">{err || 'Cargando…'}</div>;
  return (
    <>
      <div className="card row between wrap"><div><Link href="/portal" className="small">← Mi portal</Link><h1>Reservar una cita</h1></div>
        <div className="pt-steps"><span className={step === 1 ? 'on' : ''}>1 · Servicio</span><span className={step === 2 ? 'on' : ''}>2 · Fecha y hora</span><span className={step === 3 ? 'on' : ''}>3 · Confirmar</span></div></div>
      <Err msg={err} />
      <div className="card stack">
        <h2>¿Qué desea?</h2>
        <div className="row wrap">
          {([['t', 'Un tratamiento'], ['p', 'Un paquete'], ['r', 'Una promoción']] as const).map(([k, l]) => (
            <button key={k} className={'btn sm' + (kind === k ? ' primary' : '')} onClick={() => { setKind(k); setPkgId(''); setPromoId(''); setTid(''); }}>{l}</button>
          ))}
        </div>
        {kind === 'p' && <div className="pt-grid">{cat.packages.map((p: any) => (
          <div key={p.id} className={'pt-item' + (pkgId === p.id ? ' sel' : '')}><button className="pick" onClick={() => { setPkgId(p.id); setTid(''); }}>
            <strong>{p.name}</strong><span>{money(p.price)}</span><span className="small muted">{p.items.map((i: any) => `${i.name} ×${i.sessions}`).join(' · ')}</span></button></div>))}</div>}
        {kind === 'r' && <div className="pt-grid">{cat.promotions.map((p: any) => (
          <div key={p.id} className={'pt-item' + (promoId === p.id ? ' sel' : '')} style={p.upcoming ? { opacity: .55 } : undefined}>
            <button className="pick" disabled={p.upcoming} onClick={() => setPromoId(p.id)}><strong>{p.name}</strong><span className="pill ok" style={{ alignSelf: 'flex-start' }}>{promoBadge(p)}</span>
              {p.description && <span className="small muted">{p.description}</span>}{p.upcoming && <span className="pill mute" style={{ alignSelf: 'flex-start' }}>Muy pronto</span>}</button></div>))}</div>}
        {(kind === 't' || (kind === 'p' && pkgId) || (kind === 'r' && promoId)) && (
          <>
            <div className="small muted">{kind === 'p' ? 'Elija con qué tratamiento del paquete comienza:' : kind === 'r' ? 'Elija el tratamiento al que aplicará la promoción:' : 'Elija el tratamiento:'}</div>
            <div className="pt-grid">{options.map((t: any) => {
              const full = cat.treatments.find((x: any) => x.id === t.id) ?? t;
              return <div key={t.id} className={'pt-item' + (tid === t.id ? ' sel' : '')}><button className="pick" onClick={() => setTid(t.id)}>
                <strong>{t.name}</strong><span className="small muted">{full.durationMinutes} min{full.price ? ` · ${money(full.price)} la sesión` : ''}</span></button></div>;
            })}</div>
          </>
        )}
      </div>

      {tid && (
        <div className="card stack">
          <h2>Fecha y hora</h2>
          <input className="input" type="date" min={todayStr()} value={date} onChange={(e) => { setDate(e.target.value); setErr(''); }} style={{ maxWidth: 220 }} />
          {date && slots && (slots.length === 0 ? <div className="muted">No hay horarios libres ese día. Pruebe con otra fecha.</div> :
            <div className="pt-slots">{slots.map((s) => <button key={s.time} className={'pt-slot' + (time === s.time ? ' sel' : '')} onClick={() => setTime(s.time)}>{s.time}</button>)}</div>)}
        </div>
      )}

      {tid && date && time && (
        <div className="card stack">
          <h2>Confirmar</h2>
          <div><strong>{treatment?.name}</strong> · {date.split('-').reverse().join('/')} a las {time}{pkg ? ` · Paquete ${pkg.name}` : ''}{promo ? ` · Promoción ${promo.name} (-${Number(promo.discountPercent)}%)` : ''}</div>
          <textarea className="input" rows={2} placeholder="Comentario para el spa (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
          <div><button className="btn primary" disabled={busy} onClick={confirm}>{busy ? 'Reservando…' : 'Confirmar reserva'}</button></div>
        </div>
      )}
    </>
  );
}
export default function Reservar() { return <Suspense fallback={<div className="empty">Cargando…</div>}><Wizard /></Suspense>; }
