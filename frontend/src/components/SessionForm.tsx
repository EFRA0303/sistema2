'use client';
import { useEffect, useRef, useState } from 'react';
import { api, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { currencySymbol } from '@/lib/currency';
import { hasAllergy, apptSvc, fmtDateTime, isPartial, money, opts, toLocalInput , payOpts } from '@/lib/format';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { Select } from './Select';
import { Err } from './ui';
import { SessionControl, CtlState, emptyCtl, ctlBody } from './SessionControl';
import { purchaseIds } from '@/lib/purchaseIds';

type Used = { productId: string; quantity: string; batchId: string; notes: string };
const MAX_PHOTO = 5 * 1024 * 1024;

/** Área de texto con contador de caracteres. */
function Area({ label, value, onChange, max, placeholder, required, rows = 3 }: { label: string; value: string; onChange: (v: string) => void; max: number; placeholder?: string; required?: boolean; rows?: number }) {
  return (
    <div className="sf-area"><label className={'f' + (required ? ' req' : '')}>{label}</label>
      <textarea className="input" rows={rows} maxLength={max} required={required} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      <span>{value.length} / {max}</span></div>
  );
}

/**
 * Registrar sesión en 4 pasos: procedimiento, productos, evaluación y registro adicional.
 * A la izquierda queda el contexto (paciente, avance del tratamiento, profesional, fecha y cita).
 */
export function SessionModal({ patientId, onClose, onDone, prefill }: { patientId: string; onClose: () => void; onDone: () => void; prefill?: { appointmentId?: string; physiotherapistId?: string; treatmentId?: string } }) {
  const { user, can } = useAuth();
  const [patient, setPatient] = useState<any>(); const [pts, setPts] = useState<any[]>([]); const [trs, setTrs] = useState<any[]>([]);
  const [physios, setPhysios] = useState<any[]>([]); const [prods, setProds] = useState<any[]>([]); const [appts, setAppts] = useState<any[]>([]);
  const [f, setF] = useState<any>({ patientTreatmentId: '', physiotherapistId: '', sessionAt: toLocalInput(new Date()), appointmentId: '', zones: '', technique: '', observations: '', recommendations: '', evolution: '', consentChecked: false, healthChecked: false });
  const [sale, setSale] = useState<{ productId: string; quantity: string }[]>([]);
  const [used, setUsed] = useState<Used[]>([]); const [sel, setSel] = useState<Record<string, { on: boolean; qty: string }>>({}); const [np, setNp] = useState<{ name: string; unit: string } | null>(null); const [npBusy, setNpBusy] = useState(false); const [npErr, setNpErr] = useState(''); const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [warns, setWarns] = useState<{ kind: string; text: string }[]>([]); const [pay, setPay] = useState({ now: true, amount: '', method: 'cash' });
  const [myPhysio, setMyPhysio] = useState('');   // si quien registra es fisioterapeuta, el profesional queda fijo
  const [last, setLast] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [ctl, setCtl] = useState<CtlState>(emptyCtl()); const [allPts, setAllPts] = useState<any[]>([]);
  const set = (k: string, v: any) => setF((s: any) => ({ ...s, [k]: v }));

  useEffect(() => {
    api(`/patients/${patientId}`).then(setPatient).catch(() => {});
    api('/sessions', { query: { patientId, limit: 1 } }).then((r) => setLast(r.data[0] ?? null)).catch(() => {});
    api('/patient-treatments', { query: { patientId } }).then((r) => {
      setAllPts(r.data);
      const ok = r.data.filter((x: any) => ['active', 'in_progress'].includes(x.status) && x.usedSessions < x.totalSessions); setPts(ok);
      const match = (prefill?.treatmentId && ok.find((x: any) => x.treatmentId === prefill.treatmentId)) || (ok.length === 1 ? ok[0] : null);
      if (match) set('patientTreatmentId', match.id);
      else if (prefill?.treatmentId) set('patientTreatmentId', `loose:${prefill.treatmentId}`);   // sin paquete para el servicio de la cita → sesión suelta
    });
    api('/treatments', { query: { active: true, limit: 500 } }).then((r) => setTrs(r.data)).catch(() => {});
    api('/physiotherapists', { query: { active: true } }).then((r) => { setPhysios(r.data); const mine = r.data.find((x: any) => x.userId === user?.id); setMyPhysio(mine?.id ?? ''); const me = mine ?? r.data.find((x: any) => x.id === prefill?.physiotherapistId); if (me) set('physiotherapistId', me.id); });
    api('/sessions/meta/products').then((r) => setProds(r.data)).catch(() => {});
    api('/appointments', { query: { patientId, limit: 50 } }).then((r) => { setAppts(r.data.filter((a: any) => ['scheduled', 'confirmed'].includes(a.status))); if (prefill?.appointmentId) set('appointmentId', prefill.appointmentId); }).catch(() => {});
  }, [patientId, user]);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []);   // eslint-disable-line react-hooks/exhaustive-deps

  // Sesión suelta: el valor del selector es «loose:<id del tratamiento>»
  const looseId = String(f.patientTreatmentId).startsWith('loose:') ? String(f.patientTreatmentId).slice(6) : '';
  const looseT = trs.find((t) => t.id === looseId); const ptId = looseId ? '' : f.patientTreatmentId; const pt = pts.find((x) => x.id === ptId);
  const canCharge = can('sales', 'create'); const canPhoto = can('files', 'create');
  useEffect(() => { api('/sessions/meta/precheck', { query: { patientId, patientTreatmentId: ptId || undefined } }).then((r: any) => setWarns(r.warnings ?? [])).catch(() => setWarns([])); }, [patientId, ptId]);
  // Productos: los de uso profesional se registran como insumo; los marcados «a la venta» se pueden cobrar al paciente
  const usable = prods.filter((p) => p.sessionUse !== false); const sellable = prods.filter((p) => p.forSale && Number(p.salePrice) > 0);
  const saleLines = sale.filter((x) => x.productId && Number(x.quantity) > 0).map((x) => { const p = prods.find((y) => y.id === x.productId); return { productId: x.productId, quantity: Number(x.quantity), name: p?.name ?? '', price: Number(p?.salePrice ?? 0) }; });
  const saleTotal = saleLines.reduce((a, x) => a + x.quantity * x.price, 0);
  const due = (looseT ? Number(looseT.price) : 0) + saleTotal;       // lo que se cobra hoy: sesión suelta + productos
  useEffect(() => { setPay((x) => ({ ...x, amount: due ? String(Math.round(due * 100) / 100) : '' })); }, [due]);

  const n = pt ? pt.usedSessions + 1 : 1, total = pt ? pt.totalSessions : 1, pct = Math.round((n / total) * 100);
  const tName = pt?.treatment?.name ?? looseT?.name ?? '—'; const physio = physios.find((x) => x.id === f.physiotherapistId); const appt = appts.find((a) => a.id === f.appointmentId);
  // Solo los tratamientos que tiene el paciente, en el orden de sus paquetes (primero los paquetes, luego los sueltos; el más antiguo primero)
  const ptsSorted = [...pts].sort((a, b) => Number(!!b.packageId) - Number(!!a.packageId) || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')));
  // Sesión suelta: solo para el tratamiento de la cita (o el que se pidió) que el paciente aún no tiene en un paquete activo
  const looseIds = [prefill?.treatmentId, ...((appt?.services?.length ? appt.services.map((x: any) => x.id) : [appt?.treatmentId]))].filter(Boolean) as string[];
  const looseOpts = trs.filter((t) => looseIds.includes(t.id) && !pts.some((x) => x.treatmentId === t.id));
  // Agrupados por paquete (PAQ-/PP-) o como tratamiento suelto
  const groups = (() => {
    const m = new Map<string, { key: string; label: string; items: any[] }>();
    for (const x of ptsSorted) {
      const k = x.packageId ?? 'suelto'; const pk = x.package;
      if (!m.has(k)) m.set(k, { key: k, label: x.packageId ? (pk?.code && pk?.name?.includes(pk.code) ? pk.name : [pk?.code, pk?.name].filter(Boolean).join(' · ')) || 'Paquete' : 'Tratamientos sueltos', items: [] });
      m.get(k)!.items.push(x);
    }
    if (looseOpts.length) m.set('loose', { key: 'loose', label: 'Sesión suelta (se cobra hoy)', items: looseOpts.map((t) => ({ loose: true, t })) });
    return [...m.values()];
  })();
  // Al elegir una cita, se marca el tratamiento de esa cita por defecto
  useEffect(() => {
    if (!appt || !pts.length && !trs.length) return;
    const ids: string[] = appt.services?.length ? appt.services.map((x: any) => x.id) : [appt.treatmentId].filter(Boolean);
    const m = ptsSorted.find((x) => x.id === appt.patientTreatmentId) ?? ptsSorted.find((x) => ids.includes(x.treatmentId));
    if (m) set('patientTreatmentId', m.id); else if (ids[0] && trs.some((t) => t.id === ids[0])) set('patientTreatmentId', `loose:${ids[0]}`);
  }, [f.appointmentId, pts, trs.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  const P = (id: string) => prods.find((p) => p.id === id);
  // Productos sugeridos del tratamiento de esta sesión: se marcan (ml/g) o se indican en unidades
  const tId = pt?.treatmentId ?? looseId;
  const sugList = ((trs.find((t) => t.id === tId)?.suggestedProducts ?? []) as { productId: string; quantity: number }[]).map((x) => ({ ...x, p: prods.find((y) => y.id === x.productId) })).filter((x) => x.p && x.p.sessionUse !== false);
  const sugKey = sugList.map((x) => x.productId).join(',');
  useEffect(() => { setSel(Object.fromEntries(sugList.map((x) => [x.productId, { on: false, qty: String(x.quantity) }]))); }, [tId, sugKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  const setQ = (id: string, d: number) => setSel((m) => ({ ...m, [id]: { ...m[id], qty: String(Math.max(1, Math.round((Number(m[id]?.qty) || 1) + d))) } }));
  const [low, setLow] = useState<Record<string, boolean>>({});
  async function warnLow(id: string) {
    try { await api('/sessions/meta/running-low', { method: 'POST', body: { productId: id, treatment: trs.find((t) => t.id === tId)?.name } }); setLow((m) => ({ ...m, [id]: true })); } catch (e: any) { setNpErr(e.message); }
  }
  const LowBtn = ({ id }: { id: string }) => low[id] ? <span className="small" style={{ color: 'var(--brand)' }}>✓ Aviso enviado al administrador</span> : <button type="button" className="btn sm sf-low" onClick={() => warnLow(id)}>⚠ Avisar: se está agotando</button>;
  async function createProduct() {
    if (!np) return; setNpErr(''); setNpBusy(true);
    try {
      const r: any = await api('/sessions/meta/new-product', { method: 'POST', body: { name: np.name, unit: np.unit } });
      setProds((x) => [...x, r]); setUsed((x) => [...x, { productId: r.id, quantity: '1', batchId: '', notes: '' }]); setNp(null);
    } catch (e: any) { setNpErr(e.message); } finally { setNpBusy(false); }
  }
  const upd = (k: number, patch: Partial<Used>) => setUsed((x) => x.map((y, i) => (i === k ? { ...y, ...patch } : y)));

  function addPhotos(list: FileList | null) {
    if (!list) return; setErr('');
    const ok: { file: File; url: string }[] = [];
    for (const file of Array.from(list)) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setErr('Solo se aceptan fotografías JPG, PNG o WEBP.'); continue; }
      if (file.size > MAX_PHOTO) { setErr(`«${file.name}» pesa más de 5 MB.`); continue; }
      ok.push({ file, url: URL.createObjectURL(file) });
    }
    setPhotos((x) => [...x, ...ok].slice(0, 6)); if (fileRef.current) fileRef.current.value = '';
  }

  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (!f.patientTreatmentId) return setErr('Elija el tratamiento del paciente (o una sesión suelta).');
    if (!f.physiotherapistId) return setErr('Elija el fisioterapeuta responsable.');
    setBusy(true);
    try {
      const payment = due > 0 && canCharge && pay.now && Number(pay.amount) > 0 ? { amount: Number(pay.amount), method: pay.method } : undefined;
      const loose = { ...(looseId ? { loose: true, treatmentId: looseId } : {}), payment, sale: saleLines.map((x) => ({ productId: x.productId, quantity: x.quantity })) };
      const saved: any = await api('/sessions', { method: 'POST', body: {
        ...f, ...loose, patientId, sessionAt: new Date(f.sessionAt).toISOString(), patientTreatmentId: ptId || undefined, appointmentId: f.appointmentId || undefined, control: ctlBody(ctl),
        products: [
          ...sugList.filter((x) => sel[x.productId]?.on).map((x) => ({ productId: x.productId, quantity: isPartial(x.p) ? 1 : Number(sel[x.productId]?.qty) || 1 })),
          ...used.filter((u) => u.productId && Number(u.quantity) > 0 && !sel[u.productId]?.on).map((u) => ({ productId: u.productId, quantity: isPartial(P(u.productId)) ? 1 : Number(u.quantity), batchId: u.batchId || undefined, notes: u.notes || undefined })),
        ],
      } });
      // Las fotos se suben después: si alguna falla, la sesión ya quedó registrada
      let failed = 0;
      for (const p of photos) {
        try { const fd = new FormData(); fd.set('file', p.file); fd.set('patientId', patientId); fd.set('kind', 'photo'); fd.set('stage', 'during'); if (f.zones) fd.set('bodyArea', f.zones.slice(0, 60)); if (saved?.id) fd.set('sessionId', saved.id); if (ptId) fd.set('patientTreatmentId', ptId); fd.set('title', `Sesión ${n} · ${tName}`); await upload('/patient-files/upload', fd); }
        catch { failed++; }
      }
      // Fotos del control: se suben y quedan ligadas al control de esta sesión
      if (saved?.control?.id && ctl.files.length) {
        const ids: Record<string, string> = {};
        for (const [i, p] of ctl.files.entries()) {
          try { const fd = new FormData(); fd.set('file', p.file); fd.set('patientId', patientId); fd.set('kind', 'photo'); fd.set('stage', 'during'); fd.set('title', `Control · sesión ${n} · foto ${i + 1}`); if (ptId) fd.set('patientTreatmentId', ptId); const up: any = await upload('/patient-files/upload', fd); ids[`c${i + 1}`] = up.id; } catch { failed++; }
        }
        if (Object.keys(ids).length) { try { await api(`/measurements/${saved.control.id}`, { method: 'PATCH', body: { photos: ids } }); } catch { failed++; } }
      }
      onDone();
      const skipped: string[] = saved?.extraSkipped ?? [];
      if (failed || skipped.length) {
        setPhotos([]); setBusy(false);
        setErr([failed ? `La sesión se registró, pero ${failed} fotografía(s) no se pudieron subir. Puede agregarlas desde la pestaña Fotografías.` : 'La sesión se registró.', skipped.length ? `No se descontó sesión de ${skipped.join(', ')}: el paciente no tiene sesiones disponibles de ese tratamiento.` : ''].filter(Boolean).join(' '));
        return;
      }
      onClose();
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal sf" onSubmit={go} aria-label="Registrar sesión">
        <aside className="sf-side">
          <div className="sf-who">
            {patient && <Avatar kind="patients" id={patient.id} photoAt={patient.photoAt} name={`${patient.firstName} ${patient.lastName}`} size={108} />}
            <b>{patient ? `${patient.firstName} ${patient.lastName}` : '…'}</b>
            <span className="pill info">{patient?.code ?? 'Paciente'}</span>
            {hasAllergy(patient?.allergies) && <span className="pill bad">⚠ Alergias: {patient.allergies}</span>}
          </div>
          <div className="sf-prog">
            <b>Sesión del tratamiento</b>
            <span>{f.patientTreatmentId ? (looseT ? 'Sesión suelta · sin paquete' : `${n} de ${total} sesiones`) : 'Elija el tratamiento'}</span>
            <div className="sf-bar"><i><u style={{ width: `${f.patientTreatmentId ? pct : 0}%` }} /></i><em>{f.patientTreatmentId ? pct : 0}%</em></div>
          </div>
          <div className="sf-field"><label className="f req"><Icon name="catalog" size={15} /> Tratamiento</label>
            <Select className="input" value={f.patientTreatmentId} onChange={(e) => set('patientTreatmentId', e.target.value)}>
              <option value="">— Seleccione —</option>
              {groups.map((g) => <optgroup key={g.key} label={g.label}>{g.items.map((x: any) => x.loose
                ? <option key={`l${x.t.id}`} value={`loose:${x.t.id}`} data-end={money(x.t.price)} data-btn={`${x.t.name} · sesión suelta`}>{x.t.name}</option>
                : <option key={x.id} value={x.id} data-end={`Sesión ${x.usedSessions + 1} de ${x.totalSessions}`} data-btn={`${x.treatment.name} · Sesión ${x.usedSessions + 1} de ${x.totalSessions}`}>{x.treatment.name}</option>)}</optgroup>)}
            </Select></div>
          <div className="sf-field"><label className="f req"><Icon name="physios" size={15} /> Profesional</label>
            <Select className="input" disabled={!!myPhysio} value={f.physiotherapistId} onChange={(e) => set('physiotherapistId', e.target.value)}><option value="">— Seleccione —</option>{physios.map((x) => <option key={x.id} value={x.id}>{x.fullName}</option>)}</Select>
            {myPhysio && <small className="muted">La sesión se registra a su nombre.</small>}</div>
          <div className="sf-field"><label className="f req"><Icon name="calendar" size={15} /> Fecha y hora</label><input className="input" type="datetime-local" required value={f.sessionAt} onChange={(e) => set('sessionAt', e.target.value)} /></div>
          <div className="sf-field"><label className="f"><Icon name="appointments" size={15} /> Cita asociada</label>
            <Select className="input" value={f.appointmentId} onChange={(e) => set('appointmentId', e.target.value)}><option value="">— Ninguna —</option>{appts.map((a) => <option key={a.id} value={a.id}>{fmtDateTime(a.startsAt)} · {apptSvc(a, 'Cita')}</option>)}</Select>
            {appt && <small className="muted">Al registrar, la cita queda como «Asistió».</small>}
            {appt?.services?.length > 1 && <small className="muted" style={{ display: 'block', marginTop: 4 }}>Esta cita incluye {appt.services.length} tratamientos ({appt.services.map((x: any) => x.name).join(' + ')}): se descuenta 1 sesión de cada uno.</small>}</div>
          {last && <div className="sf-last"><b>Última sesión</b><span>{fmtDateTime(last.sessionAt)}</span><span>{last.treatment?.name} · {last.physiotherapist?.fullName}</span>{(last.evolution || last.recommendations) && <em>{last.evolution || last.recommendations}</em>}</div>}
        </aside>

        <div className="sf-main">
          <header className="sf-head">
            <div><h2>Registrar sesión</h2><p>Documente todo lo realizado en la sesión del paciente</p></div>
            <div className="row"><span className="pill ok">● En proceso</span><button type="button" className="btn sm" aria-label="Cerrar" onClick={onClose}>✕</button></div>
          </header>

          <section className="sf-sec"><h3><i>1</i> Procedimiento realizado</h3>
            <div className="sf-g2">
              <div><label className="f req">Zonas tratadas</label><input className="input" required maxLength={300} placeholder="Ej. Abdomen, cintura" value={f.zones} onChange={(e) => set('zones', e.target.value)} /></div>
              <Area label="Técnica y parámetros utilizados" required max={500} rows={2} placeholder="Ej. Aplicación con equipo de hidrocarboxiterapia, presión media, 10 min por zona." value={f.technique} onChange={(v) => set('technique', v)} />
            </div>
          </section>

          <section className="sf-sec">
            <div className="row between"><h3><i>2</i> Productos e insumos utilizados</h3></div>
            <div className="sf-sub">Marca los productos que utilizaste en esta sesión.</div>
            {sugList.length > 0 && (
              <div className="sf-pt">
                <div className="sf-pt-h"><span>Usado</span><span>Productos del tratamiento</span><span>Cantidad utilizada</span></div>
                {sugList.map((x) => { const on = !!sel[x.productId]?.on; const meas = isPartial(x.p); const ul = x.p.unit === 'unidad' ? 'unidades' : x.p.unit; return (
                  <div key={x.productId} className={'sf-pt-r' + (on ? ' on' : '')}>
                    <label className="sf-pt-c"><input type="checkbox" aria-label={`Usado: ${x.p.name}`} checked={on} onChange={(e) => setSel((m) => ({ ...m, [x.productId]: { ...(m[x.productId] ?? { qty: String(x.quantity) }), on: e.target.checked } }))} /></label>
                    <div className="sf-pt-n"><b>{x.p.name}</b><small>{meas ? 'Solo marcar' : 'Por unidad'}</small>{meas && on && <span className="sf-lowc"><LowBtn id={x.productId} /></span>}</div>
                    <div className="sf-pt-q">{meas ? <span className="muted">—</span> : on
                      ? <><input className="input" aria-label="Unidades usadas" type="number" min="1" step="1" value={sel[x.productId]?.qty ?? '1'} onChange={(e) => setSel((m) => ({ ...m, [x.productId]: { ...m[x.productId], qty: e.target.value } }))} /><span>{ul}</span></>
                      : <span className="muted">Marca para indicar cantidad</span>}</div>
                  </div>); })}
              </div>
            )}
            {(() => { const extra = used.map((u, k) => ({ u, k })).filter(({ u }) => !sugList.some((x) => x.productId === u.productId)); return (<>
              {sugList.length > 0 && extra.length > 0 && <div className="small muted" style={{ marginTop: 4 }}>OTROS PRODUCTOS USADOS</div>}
              {extra.length > 0 && (
                <div className="sf-prods">
                  <div className="sf-ph"><span>Producto / insumo</span><span>Cantidad</span><span>Unidad</span><span>Lote</span><span>Observaciones</span><span /></div>
                  {extra.map(({ u, k }) => { const p = P(u.productId); const taken = new Set([...used.filter((_, i) => i !== k).map((y) => y.productId), ...sugList.map((y) => y.productId)]); return (
                    <div key={k} className="sf-pr">
                      <Select className="input" aria-label="Producto" value={u.productId} onChange={(e) => upd(k, { productId: e.target.value, batchId: '' })}><option value="">— Producto —</option>{usable.filter((x) => !taken.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.name}{x.pendingReview ? ' (pendiente)' : ` (stock ${x.currentStock} ${x.unit})`}</option>)}</Select>
                      {isPartial(p) ? <span className="small muted">solo marcar</span> : <input className="input" aria-label="Cantidad utilizada" type="number" min="0" step="0.01" max={p?.pendingReview ? undefined : p?.currentStock} value={u.quantity} onChange={(e) => upd(k, { quantity: e.target.value })} />}
                      <span className="sf-unit">{isPartial(p) ? (p?.id ? <LowBtn id={p.id} /> : null) : p?.unit ?? '—'}{p?.pendingReview && <span className="sf-pend">pendiente</span>}</span>
                      <Select className="input" aria-label="Lote" value={u.batchId} disabled={!!p?.pendingReview} onChange={(e) => upd(k, { batchId: e.target.value })}><option value="">Automático</option>{(p?.batches ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.lotCode} · {b.quantity} {p.unit}</option>)}</Select>
                      <input className="input" aria-label="Observaciones del producto" maxLength={300} placeholder="Ej. Aplicación en abdomen" value={u.notes} onChange={(e) => upd(k, { notes: e.target.value })} />
                      <button type="button" className="btn link icon-del" title="Quitar" aria-label="Quitar producto" onClick={() => setUsed((l) => l.filter((_, i) => i !== k))}><Icon name="trash" size={16} /></button>
                    </div>); })}
                  <div className="small muted">«Automático» usa primero el lote que vence antes.</div>
                </div>)}
              {!sugList.length && !extra.length && <div className="small muted">{usable.length ? 'Sin productos sugeridos para este tratamiento. Agregue los que usó.' : 'No hay productos de uso profesional en el inventario.'}</div>}
              <div className="sf-pt-f">
                <b>{(sugList.filter((x) => sel[x.productId]?.on).length) + used.filter((u) => u.productId && !sugList.some((x) => x.productId === u.productId)).length} {(sugList.filter((x) => sel[x.productId]?.on).length + used.filter((u) => u.productId && !sugList.some((x) => x.productId === u.productId)).length) === 1 ? 'producto marcado' : 'productos marcados'}</b>
                <div className="row wrap" style={{ gap: 8 }}>
                  <span className="muted">¿Falta un producto?</span>
                  <button type="button" className="btn sf-add" disabled={!usable.length} onClick={() => setUsed((x) => [...x, { productId: '', quantity: '1', batchId: '', notes: '' }])}>+ Agregar del inventario</button>
                  {!np && <button type="button" className="btn" onClick={() => { setNp({ name: '', unit: 'unidad' }); setNpErr(''); }}>Registrar producto nuevo</button>}
                </div>
              </div>
              <div className="small muted">Los productos «solo marcar» registran el uso. Los insumos por unidad descuentan del inventario la cantidad indicada.</div>
              {np && (
                <div className="tp-box">
                  <b>Producto nuevo</b>
                  <div className="small muted">Queda «pendiente de completar» en el inventario (stock, lote y categoría los completa el administrador). Se registra en esta sesión sin descontar stock.</div>
                  <div className="row wrap" style={{ gap: 8 }}>
                    <input className="input grow" aria-label="Nombre del producto" placeholder="Ej. Gel conductor" maxLength={80} value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} />
                    <Select className="input" aria-label="Unidad" value={np.unit} onChange={(e) => setNp({ ...np, unit: e.target.value })}>{['unidad', 'ampolla', 'parche', 'aguja', 'ml', 'g'].map((x) => <option key={x} value={x}>{x}</option>)}</Select>
                    <button type="button" className="btn" onClick={() => setNp(null)}>Cancelar</button>
                    <button type="button" className="btn primary" disabled={npBusy || np.name.trim().length < 2} onClick={createProduct}>Registrar producto</button>
                  </div>
                  <Err msg={npErr} />
                </div>)}
            </>); })()}
          </section>

          <section className="sf-sec"><h3><i>3</i> Registro adicional</h3>
            <div className="sf-g2">
              <div className="stack" style={{ gap: 10 }}>
                <label className="pr-chk"><input type="checkbox" checked={f.consentChecked} onChange={(e) => set('consentChecked', e.target.checked)} /> Se verificó el consentimiento informado.</label>
                <label className="pr-chk"><input type="checkbox" checked={f.healthChecked} onChange={(e) => set('healthChecked', e.target.checked)} /> Se verificaron las observaciones de salud del paciente.</label>
              </div>
              {canPhoto && (
                <div className="sf-photos">
                  <label className="sf-drop"><Icon name="eye" size={20} /><span><b>Adjuntar fotografías (opcional)</b><small>JPG, PNG o WEBP · máx. 5 MB</small></span>
                    <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => addPhotos(e.target.files)} /></label>
                  {photos.map((p, i) => <div key={p.url} className="sf-thumb"><img src={p.url} alt={`Fotografía ${i + 1}`} /><button type="button" aria-label="Quitar fotografía" onClick={() => { URL.revokeObjectURL(p.url); setPhotos((x) => x.filter((_, j) => j !== i)); }}>✕</button></div>)}
                </div>
              )}
            </div>
          </section>

          {(() => {
            const info = purchaseIds(allPts).byNote.get(pt?.saleNoteId ?? '');
            const left = pt?.saleNoteId ? pts.filter((x) => x.saleNoteId === pt.saleNoteId).reduce((a, x) => a + Math.max(0, x.totalSessions - x.usedSessions), 0) : 0;
            return <SessionControl patientId={patientId} saleNoteId={pt?.saleNoteId ?? null} purchaseLabel={info ? `ID ${info.id} · ${info.name}` : looseT ? `Sesión suelta · ${looseT.name}` : 'Compra'} n={n} total={total}
              isLast={!!pt && total > 1 && left <= 1} canPhoto={canPhoto} value={ctl} onChange={setCtl} sectionNo={4} />;
          })()}

          {sellable.length > 0 && (
            <section className="sf-sec">
              <div className="row between"><h3><i>5</i> Venta de productos al paciente (opcional)</h3><button type="button" className="btn sm" onClick={() => setSale((x) => [...x, { productId: '', quantity: '1' }])}>+ Agregar producto a la venta</button></div>
              {!sale.length ? <div className="small muted">Si el paciente se lleva un producto, agréguelo aquí. Solo aparecen los productos marcados «A la venta»; los de uso profesional no se pueden vender.</div> : (
                <div className="sf-sale">
                  <div className="sf-sh"><span>Producto</span><span>Cantidad</span><span>Precio</span><span>Subtotal</span><span /></div>
                  {sale.map((x, k) => { const p = prods.find((y) => y.id === x.productId); const taken = new Set(sale.filter((_, i) => i !== k).map((y) => y.productId)); return (
                    <div key={k} className="sf-sr">
                      <Select className="input" aria-label="Producto a vender" value={x.productId} onChange={(e) => setSale((s) => s.map((y, i) => (i === k ? { ...y, productId: e.target.value } : y)))}><option value="">— Producto —</option>{sellable.filter((y) => !taken.has(y.id)).map((y) => <option key={y.id} value={y.id} disabled={Number(y.currentStock) <= 0}>{y.name} · {money(y.salePrice)} · stock {y.currentStock} {y.unit}{Number(y.currentStock) <= 0 ? ' (agotado)' : ''}</option>)}</Select>
                      <input className="input" aria-label="Cantidad a vender" type="number" min="1" step="1" max={p ? Number(p.currentStock) : undefined} value={x.quantity} onChange={(e) => setSale((s) => s.map((y, i) => (i === k ? { ...y, quantity: e.target.value } : y)))} />
                      <span>{p ? money(p.salePrice) : '—'}</span><b>{p ? money(Number(p.salePrice) * (Number(x.quantity) || 0)) : '—'}</b>
                      <button type="button" className="btn link icon-del" title="Quitar" aria-label="Quitar producto de la venta" onClick={() => setSale((s) => s.filter((_, i) => i !== k))}><Icon name="trash" size={16} /></button>
                    </div>); })}
                  <div className="sf-stot"><span>Total de productos</span><b>{money(saleTotal)}</b></div>
                  <div className="small muted">Se descuenta del inventario y se agrega a el recibo de pago del paciente{looseT ? ', junto con la sesión suelta (una sola boleta)' : ''}.</div>
                </div>
              )}
            </section>
          )}

          {due > 0 && (
            <div className="buy-sum">
              <div className="buy-promo">{looseT ? 'Sesión suelta · sin paquete' : 'Venta de productos'}</div>
              {looseT && <div><span>{looseT.name} · 1 sesión</span><b>{money(looseT.price)}</b></div>}
              {saleLines.map((x) => <div key={x.productId}><span>{x.name} × {x.quantity}</span><b>{money(x.price * x.quantity)}</b></div>)}
              {saleLines.length > 0 && <div className="f"><span>Total a cobrar</span><b>{money(due)}</b></div>}
              {canCharge ? (
                <div className="sf-pay">
                  <label className="row" style={{ gap: 6, minHeight: 40 }}><input type="checkbox" checked={pay.now} onChange={(e) => setPay({ ...pay, now: e.target.checked })} /> Cobrar ahora</label>
                  <div><label className="f">Monto ({currencySymbol()})</label><input className="input" type="number" min="0" max={due} step="0.01" disabled={!pay.now} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></div>
                  <div><label className="f">Método</label><Select className="input" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{payOpts().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></div>
                </div>
              ) : <div className="small muted">Se generará el recibo de pago por {money(due)} y quedará <b>pendiente de cobro en recepción</b>.</div>}
            </div>
          )}

          <Err msg={err} />
          <footer className="sf-foot">
            <div className="sf-warns">{warns.map((w) => (
              <div key={w.kind} className="ss-warn" role="status"><b>⚠ {w.kind === 'debt' ? 'Pendiente de pago' : w.kind === 'expired' ? 'Paquete vencido' : 'Consentimiento'}</b><span>{w.text}{w.kind !== 'consent' ? ' La sesión puede registrarse.' : ''}</span></div>))}</div>
            <div className="row"><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>{busy ? 'Registrando…' : looseT ? '✓ Registrar sesión suelta' : '✓ Registrar sesión'}</button></div>
          </footer>
        </div>
      </form>
    </div>
  );
}


/** Editar una sesión ya registrada: misma ventana que «Registrar sesión». Los productos se muestran solo de lectura (el inventario ya se descontó). */
export function EditSessionModal({ session, label, onClose, onDone }: { session: any; label?: string; onClose: () => void; onDone: () => void }) {
  const p = session.patient; const { user } = useAuth(); const isAdmin = user?.role === 'Administrador';
  // productos de la sesión agrupados por producto (un insumo puede haberse tomado de varios lotes)
  const initRows = (() => { const m = new Map<string, { productId: string; quantity: string; notes: string }>(); for (const x of session.products ?? []) { const cur = m.get(x.productId); const note = String(x.notes ?? '').replace(/Consumo parcial|Pendiente de completar en inventario/g, '').replace(/^[\s·]+|[\s·]+$/g, ''); if (cur) cur.quantity = String(Number(cur.quantity) + Number(x.quantity)); else m.set(x.productId, { productId: x.productId, quantity: String(Number(x.quantity)), notes: note }); } return [...m.values()]; })();
  const [rows, setRows] = useState(initRows); const [prods, setProds] = useState<any[]>([]);
  useEffect(() => { if (isAdmin) api('/sessions/meta/products').then((r) => setProds(r.data)).catch(() => {}); }, [isAdmin]);
  const P = (id: string) => prods.find((x) => x.id === id) ?? session.products?.find((x: any) => x.productId === id)?.product;
  const usable = prods.filter((x) => x.sessionUse !== false);
  const updRow = (k: number, patch: any) => setRows((r) => r.map((x, i) => (i === k ? { ...x, ...patch } : x)));
  const [f, setF] = useState({ sessionAt: toLocalInput(new Date(session.sessionAt)), zones: session.zones ?? '', technique: session.technique ?? '', observations: session.observations ?? '', evolution: session.evolution ?? '', recommendations: session.recommendations ?? '', consentChecked: !!session.consentChecked, healthChecked: !!session.healthChecked });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (isAdmin && JSON.stringify(rows) !== JSON.stringify(initRows)) {
        if (rows.some((r) => !r.productId)) { setBusy(false); return setErr('Elija el producto en cada fila o quite la fila vacía.'); }
        await api(`/sessions/${session.id}/products`, { method: 'PUT', body: { products: rows.map((r) => ({ productId: r.productId, quantity: isPartial(P(r.productId)) ? 1 : Number(r.quantity), notes: r.notes || undefined })) } });
      }
      await api(`/sessions/${session.id}`, { method: 'PATCH', body: { ...f, sessionAt: new Date(f.sessionAt).toISOString() } }); onDone(); onClose();
    }
    catch (x: any) { setErr(x.message); setBusy(false); }
  }
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal sf" onSubmit={go} aria-label="Editar sesión">
        <aside className="sf-side">
          <div className="sf-who">
            {p && <Avatar kind="patients" id={p.id} photoAt={p.photoAt} name={`${p.firstName} ${p.lastName}`} size={108} />}
            <b>{p ? `${p.firstName} ${p.lastName}` : '…'}</b>
            <span className="pill info">{p?.code ?? 'Paciente'}</span>
            {hasAllergy(p?.allergies) && <span className="pill bad">⚠ Alergias: {p.allergies}</span>}
          </div>
          <div className="sf-prog"><b>Sesión del tratamiento</b><span>{label ?? session.treatment?.name}</span></div>
          <div className="sf-field"><label className="f"><Icon name="catalog" size={15} /> Tratamiento</label><input className="input" value={session.treatment?.name ?? ''} disabled /></div>
          <div className="sf-field"><label className="f"><Icon name="physios" size={15} /> Profesional</label><input className="input" value={session.physiotherapist?.fullName ?? ''} disabled /></div>
          <div className="sf-field"><label className="f req"><Icon name="calendar" size={15} /> Fecha y hora</label><input className="input" type="datetime-local" required value={f.sessionAt} onChange={(e) => set('sessionAt', e.target.value)} /></div>
        </aside>
        <div className="sf-main">
          <header className="sf-head">
            <div><h2>Editar sesión</h2><p>Corrija lo registrado en la sesión del paciente</p></div>
            <div className="row"><span className="pill ok">● Registrada</span><button type="button" className="btn sm" aria-label="Cerrar" onClick={onClose}>✕</button></div>
          </header>
          <section className="sf-sec"><h3><i>1</i> Procedimiento realizado</h3>
            <div className="sf-g2">
              <div><label className="f">Zonas tratadas</label><input className="input" maxLength={300} placeholder="Ej. Abdomen, cintura" value={f.zones} onChange={(e) => set('zones', e.target.value)} /></div>
              <Area label="Técnica y parámetros utilizados" max={500} rows={2} placeholder="Ej. Aplicación con equipo de hidrocarboxiterapia, presión media, 10 min por zona." value={f.technique} onChange={(v) => set('technique', v)} />
            </div>
          </section>
          <section className="sf-sec"><h3><i>2</i> Productos e insumos utilizados</h3>
            {isAdmin ? (<>
              {rows.length ? <div className="sf-prods">
                <div className="sf-ph" style={{ gridTemplateColumns: 'minmax(0,2fr) 110px 40px' }}><span>Producto / insumo</span><span>Cantidad</span><span /></div>
                {rows.map((r, k) => { const pr = P(r.productId); const taken = new Set(rows.filter((_, i) => i !== k).map((y) => y.productId)); return (
                  <div key={k} className="sf-pr" style={{ gridTemplateColumns: 'minmax(0,2fr) 110px 40px' }}>
                    <Select className="input" aria-label="Producto" value={r.productId} onChange={(e) => updRow(k, { productId: e.target.value })}><option value="">— Producto —</option>{[...usable, ...(pr && !usable.some((u) => u.id === pr.id) ? [pr] : [])].filter((u) => !taken.has(u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
                    {isPartial(pr) ? <span className="small muted">solo marcar</span> : <div className="row" style={{ gap: 6 }}><input className="input" aria-label="Cantidad" type="number" min="1" step="1" value={r.quantity} onChange={(e) => updRow(k, { quantity: e.target.value })} /><span className="sf-unit">{pr?.unit ?? ''}</span></div>}
                    <button type="button" className="btn link icon-del" title="Quitar" aria-label="Quitar producto" onClick={() => setRows((l) => l.filter((_, i) => i !== k))}><Icon name="trash" size={16} /></button>
                  </div>); })}
              </div> : <div className="small muted">Sin productos registrados.</div>}
              <div className="row wrap" style={{ gap: 8 }}><button type="button" className="btn sf-add" disabled={!usable.length} onClick={() => setRows((x) => [...x, { productId: '', quantity: '1', notes: '' }])}>+ Agregar del inventario</button></div>
              <div className="small muted">Solo el administrador puede cambiar los productos. Al guardar, lo anterior vuelve al inventario y lo nuevo se descuenta (el insumo por unidad usa primero el lote que vence antes).</div>
            </>) : (<>
              {session.products?.length ? <ul className="sv-ul">{session.products.map((x: any, k: number) => <li key={k}>{x.product?.name}{isPartial(x.product) ? '' : ` · ${x.quantity}${x.product?.unit ? ' ' + x.product.unit : ''}`}</li>)}</ul> : <div className="small muted">Sin productos registrados.</div>}
              <div className="small muted">Solo el administrador puede cambiar los productos de una sesión ya registrada.</div>
            </>)}
          </section>
          <section className="sf-sec"><h3><i>3</i> Evaluación y registro adicional</h3>
            <div className="sf-g2">
              <Area label="Observaciones" max={500} rows={2} value={f.observations} onChange={(v) => set('observations', v)} />
              <Area label="Evolución observada" max={500} rows={2} value={f.evolution} onChange={(v) => set('evolution', v)} />
              <Area label="Recomendaciones" max={500} rows={2} value={f.recommendations} onChange={(v) => set('recommendations', v)} />
              <div className="stack" style={{ gap: 10 }}>
                <label className="pr-chk"><input type="checkbox" checked={f.consentChecked} onChange={(e) => set('consentChecked', e.target.checked)} /> Se verificó el consentimiento informado.</label>
                <label className="pr-chk"><input type="checkbox" checked={f.healthChecked} onChange={(e) => set('healthChecked', e.target.checked)} /> Se verificaron las observaciones de salud del paciente.</label>
              </div>
            </div>
          </section>
          <Err msg={err} />
          <footer className="sf-foot"><div className="sf-warns" /><div className="row"><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : '✓ Guardar cambios'}</button></div></footer>
        </div>
      </form>
    </div>
  );
}
