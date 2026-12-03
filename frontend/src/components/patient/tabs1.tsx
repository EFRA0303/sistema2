'use client';
import { PhoneText } from '@/components/Phone';
import { useEffect, useRef, useState } from 'react';
import { api, fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { L, fmtDate, fmtDateTime, opts, todayStr } from '@/lib/format';
import { PATIENT_FIELDS, PHYSIO_FIELD } from '@/lib/patientFields';
import { CrudTable, FormModal, FieldDef } from '../CrudTable';
import { Empty, Err, LineChart, Modal, Pill, Progress } from '../ui';
import { Select } from '@/components/Select';
import { purchaseIds } from '@/lib/purchaseIds';
import { Icon } from '@/components/Icon';

export interface TabProps { patientId: string; data: any; reload: () => void }

/* ───── Resumen ───── */
export function OverviewTab({ patientId, data, reload }: TabProps) {
  const { can } = useAuth();
  const [edit, setEdit] = useState(false);
  const p = data.patient;
  const first = data.firstMeasurement, last = data.latestMeasurement;
  const delta = (k: string) => (first && last && first.id !== last.id && first[k] != null && last[k] != null ? Math.round((last[k] - first[k]) * 10) / 10 : null);
  const metrics: [string, string, string][] = [['weight', 'Peso', 'kg'], ['waist', 'Cintura', 'cm'], ['abdomen', 'Abdomen', 'cm'], ['hip', 'Cadera', 'cm']];
  return (
    <div className="grid g2" style={{ alignItems: 'start' }}>
      <div className="stack">
        <div className="card">
          <div className="row between"><h3>Datos personales</h3>{can('patients', 'edit') && <button className="btn sm no-print" onClick={() => setEdit(true)}>Editar</button>}</div>
          <dl className="dl">
            <dt>Documento</dt><dd>{p.documentId || '—'}</dd><dt>Nacimiento</dt><dd>{fmtDate(p.birthDate)}</dd>
            <dt>Teléfono</dt><dd><PhoneText value={p.phone} /></dd><dt>Correo</dt><dd>{p.email || '—'}</dd>
            <dt>Ocupación</dt><dd>{p.occupation || '—'}</dd><dt>Dirección</dt><dd>{p.address || '—'}</dd>
            <dt>Registrado</dt><dd>{fmtDate(p.createdAt)}</dd><dt>Observaciones</dt><dd>{p.generalNotes || '—'}</dd>
          </dl>
        </div>
        <div className="card"><h3>Contactos de emergencia</h3>
          <CrudTable endpoint="emergency-contacts" module="patients" noun="contacto" addLabel="Agregar contacto" allowDelete query={{ patientId }} fixed={{ patientId }} onChange={reload}
            fields={[{ name: 'name', label: 'Nombre', required: true }, { name: 'relationship', label: 'Parentesco' }, { name: 'phone', label: 'Teléfono', type: 'phone', required: true }, { name: 'email', label: 'Correo', type: 'email' }]}
            columns={[{ key: 'name', label: 'Nombre' }, { key: 'relationship', label: 'Parentesco' }, { key: 'phone', label: 'Teléfono', render: (r) => <PhoneText value={r.phone} /> }]} emptyText="Sin contactos registrados" />
        </div>
      </div>
      <div className="stack">
        <TreatmentsCard list={data.treatments.filter((t: any) => t.status !== 'cancelled')} />
        <div className="card"><h3>Evolución de medidas</h3>
          {!last ? <Empty>Sin medidas registradas</Empty> : (
            <div className="grid g2">
              {metrics.map(([k, label, unit]) => {
                const d = delta(k);
                return (
                  <div key={k}><div className="small muted">{label}</div>
                    <div style={{ fontSize: 20, fontWeight: 700 }}>{last[k] ?? '—'} <span className="small muted">{unit}</span></div>
                    {d !== null && <div className="small" style={{ color: d <= 0 ? 'var(--ok)' : 'var(--bad)' }}>{d > 0 ? '+' : ''}{d} {unit} desde el inicio</div>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="card"><h3>Última sesión y valoración</h3>
          {data.lastSession ? <p style={{ margin: '0 0 8px' }}><b>{data.lastSession.treatment?.name}</b> · {fmtDateTime(data.lastSession.sessionAt)}<br /><span className="small muted">{data.lastSession.physiotherapist?.fullName} — {data.lastSession.evolution || data.lastSession.observations}</span></p> : <p className="muted">Sin sesiones</p>}
          {data.lastAssessment ? <p style={{ margin: 0 }}><b>Valoración {L.assessment[data.lastAssessment.type]?.toLowerCase()}</b> · {fmtDate(data.lastAssessment.assessedOn)}<br /><span className="small muted">{data.lastAssessment.diagnosis}</span></p> : <p className="muted">Sin valoraciones</p>}
        </div>
      </div>
      {edit && <FormModal title="Editar datos del paciente" fields={PATIENT_FIELDS} initial={p} onSubmit={async (b) => { await api(`/patients/${patientId}`, { method: 'PATCH', body: b }); reload(); }} onClose={() => setEdit(false)} />}
    </div>
  );
}

/* ───── Antecedentes ───── */
export { AntecedentesTab as ClinicalTab } from './Antecedentes';

/* ───── Valoraciones ───── */
export { AssessmentsTab } from './Valoraciones';

const MET: [string, string, string, string][] = [['weight', 'Peso (kg)', 'kg', '#2c7a73'], ['bmi', 'IMC', '', '#9a6a12'], ['waist', 'Cintura (cm)', 'cm', '#2b6491'], ['abdomen', 'Abdomen (cm)', 'cm', '#a83a3a'], ['hip', 'Cadera (cm)', 'cm', '#6b4f9a'], ['arms', 'Brazos (cm)', 'cm', '#4f8a3a'], ['legs', 'Piernas (cm)', 'cm', '#c06a2b']];
const MKEYS = ['weight', 'bmi', 'waist', 'abdomen', 'hip', 'arms', 'legs'];
const PCOL = ['#2c7a73', '#9a6a12', '#2b6491', '#a83a3a', '#6b4f9a', '#4a7c2c', '#c2410c', '#0e7490'];
type EvPoint = any;

/** Origen legible de cada medición */
function originOf(x: EvPoint, hasValInitial: boolean, firstId: string | null, s1Ini = false, valCode = '') {
  if (s1Ini) return `Valoración inicial${valCode ? ` · ${valCode}` : ''} · control sesión 1`;
  if (x.role === 'initial') return `Valoración inicial${x.assessmentCode ? ` · ${x.assessmentCode}` : ''}`;
  if (x.role === 'final') return `Valoración final${x.assessmentCode ? ` · ${x.assessmentCode}` : ''}${x.sessionNumber ? ` · control sesión ${x.sessionNumber}` : ''}`;
  if (x.annulled) return 'Control de una sesión anulada';
  if (x.role === 'control') return !hasValInitial && x.id === firstId ? `Medición inicial · sesión ${x.sessionNumber ?? 1}, sin valoración` : `Control · sesión ${x.sessionNumber ?? '—'}`;
  return 'Registro manual';
}

export function MeasurementsTab({ patientId, reload }: TabProps) {
  const { can } = useAuth();
  const [ev, setEv] = useState<EvPoint[]>([]);
  const [pts, setPts] = useState<any[]>([]);
  const [rk, setRk] = useState(0);
  const [sel, setSel] = useState(['weight']);
  const [pick, setPick] = useState<string>('');            // saleNoteId o 'all'
  const [selId, setSelId] = useState<string>('');          // control elegido en la lista
  const [assign, setAssign] = useState<EvPoint | null>(null);
  const [newCtl, setNewCtl] = useState(false);
  const [full, setFull] = useState(false);
  const [tracks, setTracks] = useState<Record<string, string>>({}); const [vals, setVals] = useState<Record<string, any>>({}); const [mopts, setMopts] = useState<any[]>([]);
  useEffect(() => {
    api('/assessments/meta/options').then((r: any) => setMopts(r.options ?? [])).catch(() => setMopts([]));
    api('/measurements/evolution', { query: { patientId } }).then((r: any) => { setTracks(r.tracks ?? {}); setVals(r.vals ?? {}); setEv((r.data ?? []).map((x: any) => ({ ...x, ...Object.fromEntries(Object.entries(x.extra ?? {}).filter(([, v]) => v !== null && v !== '' && !isNaN(Number(v))).map(([k, v]) => ['x:' + k, Number(v)])) }))); }).catch(() => setEv([]));
    api('/patient-treatments', { query: { patientId, limit: 500 } }).then((r: any) => setPts(r.data ?? [])).catch(() => setPts([]));
  }, [patientId, rk]);
  const { list: plist } = purchaseIds(pts);
  const purchases = plist.filter((p) => p.saleNoteId && !p.cancelled);
  const live = ev.filter((x) => !x.annulled);
  const defNote = [...purchases].reverse().find((p) => live.some((x) => x.saleNoteIds.includes(p.saleNoteId))) ?? purchases[purchases.length - 1];
  const cur = pick || defNote?.saleNoteId || 'all';
  const unassigned = ev.filter((x) => !x.saleNoteIds.length && x.role === 'measure');
  const forNote = (nid: string) => ev.filter((x) => x.saleNoteIds.includes(nid)).sort((a, b) => String(a.measuredOn).localeCompare(String(b.measuredOn)) || (a.sessionNumber ?? 0) - (b.sessionNumber ?? 0));
  /** Inicial = valoración inicial vinculada → si no, el primer control. Final = valoración final vinculada → si no, el último control. */
  function resolve(nid: string) {
    const all = forNote(nid).filter((x) => !x.annulled);
    const valIni = all.find((x) => x.role === 'initial');
    const ctrls = all.filter((x) => x.role === 'control' || x.role === 'final' || x.role === 'measure');
    /** La valoración inicial solo define qué medidas lleva la compra (y precarga la sesión 1): el gráfico y la lista parten de los controles de las sesiones. */
    const ini = ctrls[0] ?? null;
    const pending = !!valIni && ctrls.length === 0;
    const pts = all.filter((x) => x.id !== valIni?.id);
    const fin = all.find((x) => x.role === 'final') ?? [...ctrls].reverse().find((x) => x.id !== ini?.id) ?? null;
    return { all, pts, ini, fin, valIni, pending, iniIsS1: false, base: valIni ?? ini, hasValInitial: !!valIni, finalLinked: all.some((x) => x.role === 'final'), firstId: ctrls[0]?.id ?? null };
  }
  const num = (arr: EvPoint[], k: string) => arr.map((r) => (r[k] == null ? null : Number(r[k])));
  const shortTag = (x: EvPoint, r: ReturnType<typeof resolve>) => x.role === 'initial' ? 'Valoración inicial' : x.role === 'final' ? `Final${x.sessionNumber ? ` · sesión ${x.sessionNumber}` : ''}` : x.sessionNumber ? `Sesión ${x.sessionNumber}` : 'Manual';
  const tag = (x: EvPoint, r: ReturnType<typeof resolve>) => `${fmtDate(x.measuredOn).slice(0, 5)} ${shortTag(x, r).replace('Sesión ', 'S').replace(/ · sesión \d+/, '')}`;

  const r = cur !== 'all' ? resolve(cur) : null;
  /** Solo se muestran las medidas que esta compra realmente tiene (una valoración facial no muestra cintura) */
  const scope = r ? r.all : live;
  const track = r ? (tracks[cur] ?? 'body') : 'body';
  const allM: [string, string, string, string][] = [...MET.filter(([k]) => track === 'body' && scope.some((x) => x[k] != null)), ...[...new Set(scope.flatMap((x) => Object.keys(x).filter((k) => k.startsWith('x:'))))].map((k, i) => [k, k.slice(2), '', PCOL[(i + 2) % PCOL.length]] as [string, string, string, string])];
  /** Las medidas de la compra son las de su valoración inicial; si luego se agrega otra en un control, se muestra marcada como "agregada después" */
  const bs = r?.base; const baseSet = new Set<string>(bs ? [...MKEYS.filter((k) => bs[k] != null), ...Object.keys(bs).filter((k) => k.startsWith('x:'))] : []);
  if (baseSet.has('weight')) baseSet.add('bmi');   // el IMC se calcula del peso, no cuenta como medida nueva
  const hasBase = !!r && baseSet.size > 0;
  const mets = hasBase ? [...allM.filter((m) => baseSet.has(m[0])), ...allM.filter((m) => !baseSet.has(m[0]))] : allM;
  const later = new Set<string>(hasBase ? allM.filter((m) => !baseSet.has(m[0])).map((m) => m[0]) : []);
  const newBtn = can('measurements', 'create') && cur !== 'all' ? <button className="btn primary" onClick={() => setNewCtl(true)}>+ Nuevo control</button> : null;
  const vv = cur !== 'all' ? vals[cur] : null;
  /** Campos del «Nuevo control»: las medidas de la valoración inicial de esta compra (si aún no hay, las propias del tipo) */
  const ctlFields: [string, string, string][] = track === 'none' ? [] : track === 'body'
    ? [...(['weight', 'waist', 'abdomen', 'hip', 'arms', 'legs'] as const).filter((k) => !hasBase || baseSet.has(k)).map((k) => [k, MET.find((m) => m[0] === k)![1], ''] as [string, string, string]), ...[...baseSet].filter((k) => k.startsWith('x:')).map((k) => [k, k.slice(2), ''] as [string, string, string])]
    : (hasBase && [...baseSet].some((k) => k.startsWith('x:')) ? [...baseSet].filter((k) => k.startsWith('x:')).map((k) => k.slice(2)) : mopts.filter((o) => o.active && o.kind === (track === 'face' ? 'skin' : 'pain')).map((o) => o.name)).map((n) => ['x:' + n, n, mopts.find((o) => o.kind === (track === 'face' ? 'skin' : 'pain') && o.name === n)?.unit ?? ''] as [string, string, string]);
  const optName = (kind: string, key: string) => mopts.find((o) => o.kind === kind && o.key === key)?.name ?? key;
  const photoIds = (x: any): string[] => Object.values(x?.photos ?? {}).filter((v) => typeof v === 'string') as string[];
  const beforeIds = r ? (photoIds(vv?.initial).length ? photoIds(vv?.initial) : photoIds(r.ini)) : [];
  const lastPh = r ? [...r.all].reverse().find((x) => x.id !== r.ini?.id && photoIds(x).length) : null;
  const afterIds = r ? (photoIds(vv?.final).length ? photoIds(vv?.final) : photoIds(lastPh)) : [];
  const afterLbl = vv?.final && photoIds(vv.final).length ? `Valoración final · ${fmtDate(vv.final.assessedOn)}` : lastPh ? `Último control con fotos · ${fmtDate(lastPh.measuredOn)}` : '';
  const selOk = sel.filter((k) => mets.some((m) => m[0] === k)); const selX = selOk.length ? selOk : mets[0] ? [mets[0][0]] : [];
  const k0 = selX[0] ?? 'weight'; const m0 = mets.find((m) => m[0] === k0) ?? MET[0]; const unit = m0[2];
  const fmtV = (v: any) => (v == null ? '—' : `${v}${unit ? ` ${unit}` : ''}`);
  const chosen = r ? (r.pts.find((x) => x.id === selId) ?? r.fin ?? r.pts[r.pts.length - 1] ?? null) : null;
  const curP = purchases.find((p) => p.saleNoteId === cur);
  const curPts = pts.filter((t) => t.saleNoteId === cur);
  const total = curPts.reduce((a, t) => a + (t.totalSessions || 0), 0), used = curPts.reduce((a, t) => a + (t.usedSessions || 0), 0);

  let chart: React.ReactNode;
  if (!r) {
    const dates = [...new Set(live.map((x) => String(x.measuredOn)))].sort();
    const series = purchases.map((p, i) => ({ name: `ID ${p.id} · ${p.name}`, color: PCOL[i % PCOL.length], values: dates.map((d) => { const m = forNote(p.saleNoteId!).filter((x) => !x.annulled && String(x.measuredOn) === d).pop(); return m && m[k0] != null ? Number(m[k0]) : null; }) })).filter((x) => x.values.some((v) => v != null));
    chart = <LineChart labels={dates.map((d) => fmtDate(d).slice(0, 5))} series={series} />;
  } else {
    chart = <LineChart labels={r.pts.map((x) => tag(x, r))} series={mets.filter(([k]) => selX.includes(k)).map(([k, l, , c]) => ({ name: l, color: c, values: num(r.pts, k) }))} />;
  }
  const delta = r?.ini && chosen && chosen.id !== r.ini.id && r.ini[k0] != null && chosen[k0] != null ? Math.round((chosen[k0] - r.ini[k0]) * 100) / 100 : null;
  const pct = delta != null && r?.ini?.[k0] ? Math.round((delta / r.ini[k0]) * 1000) / 10 : null;
  const sgn = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;
  const note = (n: string | null | undefined) => (n ? plist.find((p) => p.saleNoteId === n) : null);
  const suggest = (x: EvPoint) => purchases.filter((p) => { const rows = pts.filter((t) => t.saleNoteId === p.saleNoteId); const st = rows.map((t) => t.startDate).sort()[0]; const en = rows.map((t) => t.expiresAt).filter(Boolean).sort().pop(); return st && String(x.measuredOn) >= st && (!en || String(x.measuredOn) <= en); });

  return (
    <div className="stack mv2">
      <div className="mv2-head"><div><h2>Medidas y evolución</h2></div></div>
      <div className="row between wrap" style={{ gap: 10, alignItems: 'center' }}>
        <div className="row wrap" style={{ gap: 6 }}>
          {r && total > 0 && <span className="pill info">Sesión {used} de {total}{used >= total ? ' · completada' : ''}</span>}
          {r && r.all.find((x) => x.role === 'initial') && <span className="pill">Valoración inicial {r.all.find((x) => x.role === 'initial')!.assessmentCode} · {fmtDate(r.all.find((x) => x.role === 'initial')!.measuredOn)}</span>}
          {r && r.finalLinked && <span className="pill ok">Valoración final {r.all.find((x) => x.role === 'final')!.assessmentCode}</span>}
        </div>
        <div className="mv2-sel">
          <Select className="input" aria-label="Compra" value={cur} onChange={(e) => { setPick(e.target.value); setSelId(''); }}>
            {purchases.map((p) => <option key={p.saleNoteId!} value={p.saleNoteId!}>{`ID ${p.id} · ${p.name}`}</option>)}
            <option value="all">Todo el historial</option>
          </Select>
        </div>
      </div>
      {!purchases.length && <div className="sc-note">El paciente aún no tiene compras (paquetes o tratamientos). Las mediciones se asocian a cada compra desde la sesión.</div>}
      <div className={r ? 'mv2-grid' : ''}>
        {r && (
          <div className="card mv2-list">
            <div className="row between"><h3>Controles</h3><span className="pill">{forNote(cur).filter((x) => x.id !== r.valIni?.id).length}</span></div>
            {!forNote(cur).filter((x) => x.id !== r.valIni?.id).length ? <Empty>Sin controles todavía</Empty> : forNote(cur).filter((x) => x.id !== r.valIni?.id).map((x) => (
              <button key={x.id} type="button" className={`mv2-tl${chosen?.id === x.id ? ' on' : ''}${x.annulled ? ' off' : ''}`} onClick={() => !x.annulled && setSelId(x.id)} disabled={x.annulled}>
                <b>{x.annulled ? 'Sesión anulada' : shortTag(x, r)}{x.annulled && <span className="pill bad">Anulado</span>}</b>
                <small>{fmtDate(x.measuredOn)} · {x.annulled ? 'No cuenta en el gráfico' : originOf(x, r.hasValInitial, r.firstId, r.iniIsS1 && x.id === r.ini?.id, r.valIni?.assessmentCode ?? '')}</small>
              </button>
            ))}
            {chosen && Object.keys(chosen.photos ?? {}).length > 0 && <div className="small muted" style={{ marginTop: 6 }}>{Object.keys(chosen.photos).length} foto(s) en el control elegido · véalas en Fotografías</div>}
          </div>
        )}
        <div className="stack" style={{ minWidth: 0 }}>
          {r && track === 'none' && <div className="card"><div className="row between wrap"><h3>Sin medición</h3>{newBtn}</div><div className="small muted">Este tratamiento no lleva medidas: solo valoración, observaciones y fotografías.</div></div>}
          {!(r && track === 'none') && <div className="card">
            <div className="row between wrap"><h3>{track === 'face' ? 'Evolución de la piel' : track === 'therapy' ? 'Evolución del dolor y la tensión' : 'Gráfico de evolución'}</h3>{!r ? <span className="small muted">Una línea por compra</span> : newBtn}</div>
            {r && !r.pending && mets.length > 0 && (
              <div className="mv2-stats">
                <div><small>Inicial</small><b>{fmtV(r.ini?.[k0])}</b><small>{r.ini ? fmtDate(r.ini.measuredOn) : 'Sin medición inicial'}</small></div>
                <div><small>{r.finalLinked ? 'Final' : 'Último control'}</small><b>{fmtV((r.fin ?? null)?.[k0])}</b><small>{r.fin ? fmtDate(r.fin.measuredOn) : '—'}</small></div>
                <div className="hl"><small>Cambio desde el inicio</small><b style={{ color: delta != null && delta <= 0 ? 'var(--ok)' : undefined }}>{delta != null ? `${sgn(delta)}${unit ? ` ${unit}` : ''}` : '—'}</b><small>{pct != null ? `${sgn(pct)} %` : ''}</small></div>
              </div>
            )}
            <div className="mv2-bar">{mets.map(([k, l, , c]) => (
              <label key={k} className="mv2-k"><input type={cur === 'all' ? 'radio' : 'checkbox'} name="mkey" checked={cur === 'all' ? k0 === k : selX.includes(k)} onChange={(e) => (cur === 'all' ? setSel([k]) : setSel(e.target.checked ? [...selX, k] : selX.filter((x) => x !== k)))} /><i style={{ background: c }} />{l}{later.has(k) && <em className="mv2-new">agregada después</em>}</label>
            ))}</div>
            {r && r.pending ? <div className="sc-note">Ya está vinculada la valoración inicial{r.valIni?.assessmentCode ? ` ${r.valIni.assessmentCode}` : ''}. El gráfico empieza con el primer control que se tome en una sesión. En la sesión 1 esos datos aparecen ya cargados para confirmarlos o ajustarlos; la fisioterapeuta decide en qué sesiones controlar.</div> : r && !mets.length ? <div className="sc-note">{track === 'body' ? 'Sin medición inicial.' : 'Aún no hay medidas registradas.'} Registre un control en una sesión (o vincule una valoración con medidas) para ver la evolución de esta compra.</div> : chart}
            {r && !r.ini && !r.pending && mets.length > 0 && <div className="sc-note">Sin medición inicial. Registre un control en una sesión (o vincule una valoración inicial) para ver la evolución de esta compra.</div>}
          </div>}
          {r && r.ini && chosen && !r.pending && mets.some(([k]) => chosen[k] != null || r.ini[k] != null) && (
            <div className="card"><h3>{chosen.id === r.ini.id ? 'Medición inicial' : r.finalLinked && chosen.role === 'final' ? 'Inicial → Final' : 'Medidas del control'}</h3>
              <div className="table-wrap"><table className="t"><thead><tr><th>Medida</th><th className="right">Inicial<div className="small muted">{fmtDate(r.ini.measuredOn)}</div></th><th className="right">{chosen.role === 'final' ? 'Final' : 'Control seleccionado'}<div className="small muted">{fmtDate(chosen.measuredOn)} · {shortTag(chosen, r)}</div></th><th className="right">Cambio<div className="small muted">desde el inicio</div></th></tr></thead>
                <tbody>{mets.filter(([k]) => chosen[k] != null || r.ini[k] != null).map(([k, l]) => { const d = chosen[k] != null && r.ini[k] != null && chosen.id !== r.ini.id ? Math.round((chosen[k] - r.ini[k]) * 100) / 100 : null; return <tr key={k}><td>{l}{later.has(k) && <em className="mv2-new">agregada después</em>}</td><td className="right">{r.ini[k] ?? '—'}</td><td className="right">{chosen[k] ?? '—'}</td><td className="right" style={{ color: d == null ? undefined : d <= 0 ? 'var(--ok)' : 'var(--warn)', fontWeight: 700 }}>{d == null ? '—' : sgn(d)}</td></tr>; })}</tbody></table></div>
              {chosen.notes && <div className="small muted" style={{ marginTop: 6 }}>Observaciones: {chosen.notes}</div>}
            </div>
          )}
          {r && (track === 'face' || track === 'therapy') && vv && (vv.initial || vv.final) && (() => {
            const src = track === 'face' ? 'faceZones' : 'texts';
            const keys = [...new Set([...Object.keys(vv.initial?.[src] ?? {}), ...Object.keys(vv.final?.[src] ?? {})])].filter((k) => (vv.initial?.[src]?.[k] || vv.final?.[src]?.[k]) && (track !== 'face' || vv.initial?.[src]?.[k] !== 'Sin evaluar' || (vv.final?.[src]?.[k] && vv.final[src][k] !== 'Sin evaluar')));
            if (!keys.length) return null;
            const kind = track === 'face' ? 'facezone' : 'mobility';
            return (
              <div className="card"><h3>{track === 'face' ? 'Zonas del rostro' : 'Movilidad y zonas tratadas'}</h3>
                <div className="table-wrap"><table className="t"><thead><tr><th>{track === 'face' ? 'Zona' : 'Dato'}</th><th>Inicial{vv.initial && <div className="small muted">{fmtDate(vv.initial.assessedOn)}</div>}</th><th>Final{vv.final && <div className="small muted">{fmtDate(vv.final.assessedOn)}</div>}</th></tr></thead>
                  <tbody>{keys.map((k) => <tr key={k}><td>{optName(kind, k)}</td><td>{vv.initial?.[src]?.[k] || '—'}</td><td>{vv.final?.[src]?.[k] || '—'}</td></tr>)}</tbody></table></div>
                {!vv.final && <div className="small muted" style={{ marginTop: 6 }}>La columna Final se completa con la valoración final de esta compra.</div>}
              </div>
            );
          })()}
          {r && (beforeIds.length > 0 || afterIds.length > 0) && (
            <div className="card"><h3>Comparación de fotografías</h3>
              <div className="mv2-ph">
                <div><div className="small muted">Antes · {vv?.initial ? `Valoración inicial · ${fmtDate(vv.initial.assessedOn)}` : r.ini ? fmtDate(r.ini.measuredOn) : ''}</div><PhotoRow ids={beforeIds} /></div>
                <div><div className="small muted">Después{afterLbl ? ` · ${afterLbl}` : ''}</div>{afterIds.length ? <PhotoRow ids={afterIds} /> : <div className="small muted">Aún sin fotografías posteriores.</div>}</div>
              </div>
            </div>
          )}
        </div>
      </div>
      {unassigned.length > 0 && (
        <div className="card"><div className="row between wrap"><div><h3>Historial anterior</h3><div className="small muted">Mediciones sin compra asignada. No se asignan solas: elija a qué compra pertenece cada una.</div></div><span className="pill">{unassigned.length}</span></div>
          <div className="table-wrap"><table className="t"><thead><tr><th>Fecha</th><th>Peso</th><th>IMC</th><th>Cintura</th><th>Abdomen</th><th>Cadera</th><th>Brazos</th><th>Piernas</th><th /></tr></thead>
            <tbody>{[...unassigned].reverse().map((x) => (
              <tr key={x.id}><td>{fmtDate(x.measuredOn)}</td>{['weight', 'bmi', 'waist', 'abdomen', 'hip', 'arms', 'legs'].map((k) => <td key={k}>{x[k] ?? '—'}</td>)}
                <td className="right">{can('measurements', 'edit') && purchases.length > 0 && <button className="btn sm" onClick={() => setAssign(x)}>Asignar a compra</button>}</td></tr>
            ))}</tbody></table></div>
        </div>
      )}
      {assign && <AssignModal point={assign} options={purchases} suggested={suggest(assign).map((p) => p.saleNoteId!)} onClose={() => setAssign(null)} onDone={() => { setAssign(null); setRk((x) => x + 1); reload(); }} />}
      {newCtl && cur !== 'all' && <NewControlModal patientId={patientId} saleNoteId={cur} track={track} fields={ctlFields} label={curP ? `ID ${curP.id} · ${curP.name}` : ''} onClose={() => setNewCtl(false)} onDone={() => { setNewCtl(false); setRk((x) => x + 1); reload(); }} />}
      <div className="row"><button className="btn sm" onClick={() => setFull((v) => !v)}>{full ? 'Ocultar' : 'Ver'} registro completo de mediciones</button></div>
      {full && (
      <CrudTable endpoint="measurements" module="measurements" noun="medición" addLabel="Registrar medidas" allowDelete query={{ patientId }} fixed={{ patientId }} refreshKey={rk}
        onChange={() => { setRk((x) => x + 1); reload(); }}
        beforeSubmit={(d) => {
          const { extraText, ...rest } = d;
          if (extraText) { const extra: Record<string, number> = {}; String(extraText).split(',').forEach((p) => { const [k, v] = p.split(':'); if (k && v && !isNaN(Number(v))) extra[k.trim()] = Number(v); }); rest.extra = extra; }
          return rest;
        }}
        fields={[
          { name: 'measuredOn', label: 'Fecha', type: 'date', default: todayStr(), required: true },
          { name: 'saleNoteId', label: 'Compra', type: 'select', full: true, options: [{ value: '', label: 'Sin asignar (historial anterior)' }, ...purchases.map((p) => ({ value: p.saleNoteId!, label: `ID ${p.id} · ${p.name}` }))], help: 'Elija la compra a la que pertenece esta medición' },
          { name: 'weight', label: 'Peso (kg)', type: 'number', step: '0.01' }, { name: 'height', label: 'Talla (cm)', type: 'number', step: '0.1', help: 'El IMC se calcula automáticamente' },
          { name: 'waist', label: 'Cintura (cm)', type: 'number', step: '0.1' }, { name: 'abdomen', label: 'Abdomen (cm)', type: 'number', step: '0.1' },
          { name: 'hip', label: 'Cadera (cm)', type: 'number', step: '0.1' }, { name: 'arms', label: 'Brazos (cm)', type: 'number', step: '0.1' }, { name: 'legs', label: 'Piernas (cm)', type: 'number', step: '0.1' },
          { name: 'extraText', label: 'Otras medidas', full: true, placeholder: 'Muslo: 55, Pantorrilla: 36', help: 'Formato nombre: valor, separadas por coma' },
          { name: 'notes', label: 'Notas', type: 'textarea' },
        ]}
        columns={[
          { key: 'measuredOn', label: 'Fecha', render: (r) => fmtDate(r.measuredOn) },
          { key: 'saleNoteId', label: 'Compra', render: (r) => { const p = note(r.saleNoteId); return p ? `ID ${p.id} · ${p.name}` : <span className="muted">Sin asignar</span>; } },
          { key: 'weight', label: 'Peso' }, { key: 'bmi', label: 'IMC' },
          { key: 'waist', label: 'Cintura' }, { key: 'abdomen', label: 'Abdomen' }, { key: 'hip', label: 'Cadera' }, { key: 'arms', label: 'Brazos' }, { key: 'legs', label: 'Piernas' },
          { key: 'extra', label: 'Otras', render: (r) => Object.entries(r.extra || {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || '—' },
        ]} />
      )}
    </div>
  );
}

/** Miniaturas de fotografías clínicas (descarga autenticada); si el rol no puede verlas, no muestra nada */
function PhotoRow({ ids }: { ids: string[] }) {
  const [urls, setUrls] = useState<string[]>([]); const [big, setBig] = useState('');
  const key = ids.join(',');
  useEffect(() => {
    let dead = false; const made: string[] = [];
    Promise.all(ids.map((i) => fileUrl(i).then((u) => { made.push(u); return u; }).catch(() => ''))).then((u) => { if (!dead) setUrls(u.filter(Boolean)); });
    return () => { dead = true; made.forEach((u) => URL.revokeObjectURL(u)); };
  }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!urls.length) return <div className="small muted">{ids.length ? 'Cargando…' : '—'}</div>;
  return (<>
    <div className="mv2-thumbs">{urls.map((u, i) => <button key={u} type="button" className="mv2-th" onClick={() => setBig(u)}><img src={u} alt={`Fotografía ${i + 1}`} /></button>)}</div>
    {big && <Modal title="Fotografía" onClose={() => setBig('')}><img src={big} alt="Fotografía ampliada" style={{ width: '100%', borderRadius: 10 }} /></Modal>}
  </>);
}

/** Control manual de una compra (fuera de una sesión): queda asignado a esa compra */
function NewControlModal({ patientId, saleNoteId, label, track, fields, onClose, onDone }: { patientId: string; saleNoteId: string; label: string; track: string; fields: [string, string, string][]; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<Record<string, string>>({ measuredOn: todayStr() }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const title = track === 'face' ? 'Nueva evaluación de la piel' : track === 'therapy' ? 'Nueva evaluación de dolor y tensión' : track === 'none' ? 'Nueva observación' : 'Nuevo control';
  const nv = (x: string) => Number(String(x).replace(',', '.'));
  async function go() {
    const extra: Record<string, number> = {}; const body: any = { patientId, saleNoteId, measuredOn: v.measuredOn, notes: v.notes || null };
    for (const [k, l, u] of fields) {
      if (!String(v[k] ?? '').trim()) continue;
      const n = nv(v[k]); if (isNaN(n) || n < 0) return setErr(`«${l}» no es válido.`);
      if (track !== 'body' && !u && n > 10) return setErr(`«${l}» va de 0 a 10.`);
      if (k.startsWith('x:')) extra[k.slice(2)] = n; else body[k] = n;
    }
    String(v.extraText ?? '').split(',').forEach((p) => { const [k, x] = p.split(':'); if (k && x && !isNaN(nv(x))) extra[k.trim()] = nv(x); });
    if (Object.keys(extra).length) body.extra = extra;
    if (track !== 'none' && !Object.keys(extra).length && !fields.some(([k]) => body[k] !== undefined)) return setErr('Ingrese al menos una medida.');
    if (track === 'none' && !body.notes) return setErr('Escriba la observación.');
    setBusy(true); setErr('');
    try { await api('/measurements', { method: 'POST', body }); onDone(); }
    catch (e: any) { setErr(e.message); setBusy(false); }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <div className="stack">
        <div className="small muted">Compra: <b>{label}</b>. Para un control con fotos, regístrelo dentro de la sesión.</div>
        <div><label className="f">Fecha</label><input className="input" type="date" value={v.measuredOn} max={todayStr()} onChange={(e) => setV({ ...v, measuredOn: e.target.value })} /></div>
        {fields.length > 0 && <div className="sc-grid">{fields.map(([k, l, u]) => <div key={k}><label className="f">{l}{track !== 'body' ? (u ? ` (${u})` : ' (0–10)') : ''}</label><input className="input" type="number" step="0.1" min="0" inputMode="decimal" value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></div>)}</div>}
        {track !== 'none' && <div><label className="f">{fields.length ? 'Otras medidas' : 'Medidas'}</label><input className="input" placeholder={track === 'body' ? 'Muslo: 55, Pantorrilla: 36' : track === 'face' ? 'Flacidez: 4, Manchas: 3' : 'Dolor: 5, Nivel de tensión: 6'} value={v.extraText ?? ''} onChange={(e) => setV({ ...v, extraText: e.target.value })} /><small className="muted">Formato nombre: valor, separadas por coma. Se marcan como «agregada después».</small></div>}
        <div><label className="f">Observaciones</label><textarea className="input" rows={2} maxLength={1000} value={v.notes ?? ''} onChange={(e) => setV({ ...v, notes: e.target.value })} /></div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={go}>Guardar</button></div>
      </div>
    </Modal>
  );
}

function AssignModal({ point, options, suggested, onClose, onDone }: { point: EvPoint; options: any[]; suggested: string[]; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState(suggested[0] ?? ''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go() {
    if (!v) return setErr('Elija la compra.'); setBusy(true); setErr('');
    try { await api(`/measurements/${point.id}`, { method: 'PATCH', body: { saleNoteId: v } }); onDone(); } catch (e: any) { setErr(e.message); setBusy(false); }
  }
  return (
    <Modal title="Asignar medición a una compra" onClose={onClose}>
      <div className="stack">
        <div className="small">Medición del <b>{fmtDate(point.measuredOn)}</b>{point.weight ? ` · ${point.weight} kg` : ''}. {suggested.length ? 'Se sugieren las compras vigentes en esa fecha.' : 'Ninguna compra estaba vigente en esa fecha: elija la que corresponda.'}</div>
        <Select className="input" value={v} onChange={(e) => setV(e.target.value)}>
          <option value="">Elija la compra…</option>
          {options.map((p) => <option key={p.saleNoteId} value={p.saleNoteId}>{`ID ${p.id} · ${p.name}${suggested.includes(p.saleNoteId) ? ' (vigente en esa fecha)' : ''}`}</option>)}
        </Select>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={go}>Asignar</button></div>
      </div>
    </Modal>
  );
}

/** Tratamiento finalizado: mismo diseño que el activo, en gris */
function DoneRow({ t }: { t: any }) {
  return (
    <div className="tr-item tr-done">
      <div className="row between"><b>{t.treatment.name}</b><Pill value="mute" label="Finalizado" /></div>
      <Progress value={t.usedSessions} max={t.totalSessions} />
      <div className="small muted">{t.usedSessions}/{t.totalSessions} sesiones · Finalizado · {t.package ? t.package.name : 'Tratamiento suelto'}</div>
    </div>
  );
}

/** Tarjeta «Tratamientos» del resumen: altura fija con scroll interno cuando hay más de los que caben */
function TreatmentsCard({ list }: { list: any[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false); const [atEnd, setAtEnd] = useState(false);
  const check = () => { const el = ref.current; if (!el) return; setMore(el.scrollHeight > el.clientHeight + 2); setAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 4); };
  useEffect(() => { check(); window.addEventListener('resize', check); return () => window.removeEventListener('resize', check); }, [list.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = (t: any) => t.status === 'finished' || t.usedSessions >= t.totalSessions;
  const pkgKey = (t: any) => (t.packageId ? `${t.saleNoteId ?? ''}|${t.packageId}` : '');
  // Paquete (compra) que aún tiene algún tratamiento sin terminar
  const openPkgs = new Set(list.filter((t) => pkgKey(t) && !done(t)).map(pkgKey));
  const live = list.filter((t) => !done(t));                                           // activos
  const doneInPkg = list.filter((t) => done(t) && pkgKey(t) && openPkgs.has(pkgKey(t))); // terminó, pero su paquete sigue activo → fila compacta debajo
  const history = list.filter((t) => done(t) && !(pkgKey(t) && openPkgs.has(pkgKey(t))));  // suelto terminado o paquete completo → historial
  const [showH, setShowH] = useState(false);
  const active = live.filter((t) => t.status === 'active' || t.status === 'in_progress').length;
  const shown = [...live, ...doneInPkg];
  return (
    <div className="card"><div className="row between"><h3 style={{ margin: 0 }}>Tratamientos</h3>{active > 0 && <span className="tr-count">{active} en curso</span>}</div>
      {!list.length && <Empty>Aún no adquirió tratamientos</Empty>}
      {!!list.length && !shown.length && <Empty>No tiene tratamientos en curso</Empty>}
      <div className="tr-wrap">
        <div ref={ref} className="tr-scroll" onScroll={check}>
          {shown.map((t: any) => done(t) ? (
            <DoneRow key={t.id} t={t} />
          ) : (
            <div key={t.id} className="tr-item">
              <div className="row between"><b>{t.treatment.name}</b><Pill value={t.status} label={L.treatment[t.status]} /></div>
              <Progress value={t.usedSessions} max={t.totalSessions} />
              <div className="small muted">{t.usedSessions}/{t.totalSessions} sesiones · quedan {t.totalSessions - t.usedSessions}{t.package ? ` · ${t.package.name}` : ''}{t.expiresAt ? ` · vence ${fmtDate(t.expiresAt)}` : ''}</div>
            </div>
          ))}
        </div>
        {more && !atEnd && <div className="tr-fade" aria-hidden />}
      </div>
      {more && !atEnd && <div className="small muted" style={{ textAlign: 'center', marginTop: 4 }}>↓ desplácese para ver los demás</div>}
      {history.length > 0 && (
        <div className="tr-hist">
          <button type="button" className="tr-hist-b" aria-expanded={showH} onClick={() => setShowH((x) => !x)}>Historial de tratamientos <span className="tr-count">{history.length}</span><span className="tr-hist-c">{showH ? '▴' : '▾'}</span></button>
          {showH && history.map((t: any) => (
            <DoneRow key={t.id} t={t} />
          ))}
        </div>
      )}
    </div>
  );
}
