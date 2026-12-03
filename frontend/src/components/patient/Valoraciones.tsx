'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { L, fmtDate, money, todayStr } from '@/lib/format';
import { AuthImage, Empty, Err, Modal, Pill } from '../ui';
import { Select } from '@/components/Select';
import type { TabProps } from './tabs1';
import { purchaseIds } from '@/lib/purchaseIds';

type MType = { id: string; name: string; active: boolean; position: number };
type Opt = { id: string; kind: string; key: string; name: string; active: boolean; position: number; unit: string | null; options: string[] };

type ZoneEval = Record<string, string>;
type Form = {
  type: string; assessedOn: string; physiotherapistId: string; objective: string; zones: string[];
  vitals: Record<string, string>;
  weight: string; height: string; rows: { name: string; value: string }[];
  zoneEval: Record<string, ZoneEval>; photoConsent: boolean; photos: Record<string, string>; photoLabels: Record<string, string>;
  conclusion: string; treatmentId: string; sessions: string; nextReviewDate: string;
  comp: { fat: string; muscle: string; visceral: string; water: string };
  track: string; scales: Record<string, string>; faceZones: Record<string, string>; texts: Record<string, string>;
};
const s = (v: any) => (v === null || v === undefined ? '' : String(v));
const blankEval = (): ZoneEval => ({ notes: '' });

/** Las zonas activas del catálogo van primero y en su orden; se conservan las ya anotadas (aunque estén ocultas) y las personalizadas */
function mergeRows(cur: { name: string; value: string }[], types: MType[]) {
  const have = new Map(cur.map((r) => [r.name.toLowerCase(), r]));
  const act = types.filter((t) => t.active);
  const out = act.map((t) => ({ name: t.name, value: have.get(t.name.toLowerCase())?.value ?? '' }));
  const names = new Set(act.map((t) => t.name.toLowerCase()));
  cur.forEach((r) => { if (!names.has(r.name.toLowerCase()) && (r.value !== '' || !types.some((t) => t.name.toLowerCase() === r.name.toLowerCase()))) out.push(r); });
  return out;
}
function toForm(r: any | null, first: boolean, myPhysio: string): Form {
  const d = r?.details ?? {};
  const rows = (d.rows ?? []).map((x: any) => ({ name: x.name, value: s(x.value) }));
  return {
    type: r?.type ?? (first ? 'initial' : 'periodic'), assessedOn: r?.assessedOn ?? todayStr(), physiotherapistId: r?.physiotherapistId ?? myPhysio,
    objective: d.objective ?? r?.goals ?? '', zones: d.zones ?? [],
    vitals: Object.fromEntries(Object.entries(d.vitals ?? {}).map(([k, v]) => [k, s(v)])),
    weight: s(d.weight), height: s(d.height), rows,
    zoneEval: Object.fromEntries(Object.entries(d.zoneEval ?? {}).map(([k, v]: any) => [k, { ...blankEval(), ...v }])),
    photoConsent: !!d.photoConsent, photos: d.photos ?? {}, photoLabels: d.photoLabels ?? {},
    conclusion: r?.diagnosis ?? '', treatmentId: s(d.treatmentId), sessions: s(d.sessions), nextReviewDate: r?.nextReviewDate ?? '',
    comp: { fat: s(d.comp?.fat), muscle: s(d.comp?.muscle), visceral: s(d.comp?.visceral), water: s(d.comp?.water) },
    track: d.track ?? 'body', scales: Object.fromEntries(Object.entries(d.scales ?? {}).map(([k, v]) => [k, s(v)])), faceZones: d.faceZones ?? {}, texts: d.texts ?? {},
  };
}

const Cam = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l1.6-2.2h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.6" /></svg>;
const Sec = ({ n, t, children, cls, right }: { n: number; t: string; children: React.ReactNode; cls?: string; right?: React.ReactNode }) => <section className={'vl-sec ' + (cls ?? '')}><h4><span>{n}. {t}</span>{right}</h4><div className="vl-body">{children}</div></section>;
const Chips = ({ opts, v, on }: { opts: string[]; v: string; on: (x: string) => void }) => <div className="vl-chips">{opts.map((o) => <button key={o} type="button" className={v === o || (!v && o === 'Sin evaluar') ? 'on' : ''} onClick={() => on(o === 'Sin evaluar' ? '' : o)}>{o}</button>)}</div>;
const Unit = ({ value, on, unit, ...p }: { value: string; on: (x: string) => void; unit: string } & Record<string, any>) => <div className="vl-unit"><input className="input" inputMode="decimal" value={value} onChange={(e) => on(e.target.value)} {...p} /><span>{unit}</span></div>;

/* ───── Catálogo de zonas de medición (administrador) ───── */
function MeasureTypesModal({ types, suggestions, onChange, onClose }: { types: MType[]; suggestions: { name: string; uses: number }[]; onChange: () => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(''); const [edit, setEdit] = useState<{ id: string; v: string } | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<any>) => { setErr(''); setBusy(true); try { await fn(); await onChange(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  const add = (n: string) => run(async () => { await api('/body-measure-types', { method: 'POST', body: { name: n } }); setName(''); });
  const move = (i: number, dir: number) => { const a = types[i], b = types[i + dir]; if (!a || !b) return; run(async () => { await api(`/body-measure-types/${a.id}`, { method: 'PATCH', body: { position: b.position } }); await api(`/body-measure-types/${b.id}`, { method: 'PATCH', body: { position: a.position === b.position ? a.position + dir : a.position } }); }); };
  return (
    <Modal title="Zonas de medición predefinidas" onClose={onClose}>
      <div className="small muted" style={{ marginBottom: 10 }}>Estas zonas aparecen en toda valoración nueva. Ordénalas y oculta las que no se usan.</div>
      <div className="mt-list">
        {types.map((t, i) => (
          <div key={t.id} className={'mt-row' + (t.active ? '' : ' off')}>
            <span className="mt-mv"><button type="button" aria-label="Subir" disabled={busy || i === 0} onClick={() => move(i, -1)}>▲</button><button type="button" aria-label="Bajar" disabled={busy || i === types.length - 1} onClick={() => move(i, 1)}>▼</button></span>
            {edit?.id === t.id
              ? <input className="input grow" autoFocus maxLength={40} value={edit.v} onChange={(e) => setEdit({ id: t.id, v: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') run(async () => { await api(`/body-measure-types/${t.id}`, { method: 'PATCH', body: { name: edit.v } }); setEdit(null); }); if (e.key === 'Escape') setEdit(null); }} />
              : <span className="grow">{t.name}</span>}
            <button type="button" className="btn sm" disabled={busy} onClick={() => (edit?.id === t.id ? run(async () => { await api(`/body-measure-types/${t.id}`, { method: 'PATCH', body: { name: edit.v } }); setEdit(null); }) : setEdit({ id: t.id, v: t.name }))}>{edit?.id === t.id ? 'Guardar' : 'Renombrar'}</button>
            <button type="button" className={'btn sm' + (t.active ? '' : ' primary')} disabled={busy} onClick={() => run(() => api(`/body-measure-types/${t.id}`, { method: 'PATCH', body: { active: !t.active } }))}>{t.active ? 'Ocultar' : 'Mostrar'}</button>
          </div>))}
      </div>
      <div className="row" style={{ gap: 8, marginTop: 10 }}>
        <input className="input grow" maxLength={40} placeholder="Nueva zona, ej. Brazo derecho" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && add(name)} />
        <button type="button" className="btn primary" disabled={busy || name.trim().length < 2} onClick={() => add(name)}>Agregar</button>
      </div>
      {suggestions.length > 0 && <div className="mt-sug"><b>Agregadas por fisioterapeutas</b><div className="vl-chips" style={{ marginTop: 6 }}>{suggestions.map((x) => <button key={x.name} type="button" disabled={busy} onClick={() => add(x.name)}>{x.name} · {x.uses} {x.uses === 1 ? 'uso' : 'usos'} +</button>)}</div></div>}
      <div className="small muted" style={{ marginTop: 10 }}>Ocultar una zona no borra los datos ya guardados en las valoraciones de las pacientes.</div>
      <Err msg={err} />
    </Modal>
  );
}

/* ───── Opciones configurables de la valoración (administrador) ───── */
type KindCfg = { kind: string; title: string; noAdd?: boolean };
const UNIT_KINDS = ['vital', 'skin', 'pain'];
function OptionsModal({ title, kinds, opts, onChange, onClose }: { title: string; kinds: KindCfg[]; opts: Opt[]; onChange: () => Promise<void>; onClose: () => void }) {
  const [tab, setTab] = useState(kinds[0].kind); const kind = tab;
  const list = opts.filter((o) => o.kind === kind).sort((a, b) => a.position - b.position);
  const [name, setName] = useState(''); const [extra, setExtra] = useState(''); const [edit, setEdit] = useState<{ id: string; name: string; extra: string } | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<any>) => { setErr(''); setBusy(true); try { await fn(); await onChange(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  const payload = (k: string, n: string, x: string) => ({ name: n, ...(UNIT_KINDS.includes(k) ? { unit: x } : k === 'criterion' ? { options: x.split(',').map((t) => t.trim()).filter(Boolean) } : {}) });
  const extraOf = (o: Opt) => (UNIT_KINDS.includes(o.kind) ? o.unit ?? '' : o.kind === 'criterion' ? o.options.join(', ') : '');
  const ph = kind === 'skin' || kind === 'pain' ? 'Unidad (opcional). Sin unidad = escala de 0 a 10' : UNIT_KINDS.includes(kind) ? 'Unidad (opcional), ej. %' : 'Opciones separadas por coma, ej. Ausente, Leve, Marcada';
  const add = () => run(async () => { await api('/assessment-options', { method: 'POST', body: { kind, ...payload(kind, name, extra) } }); setName(''); setExtra(''); });
  const move = (i: number, dir: number) => { const a = list[i], b = list[i + dir]; if (!a || !b) return; run(async () => { await api(`/assessment-options/${a.id}`, { method: 'PATCH', body: { position: b.position } }); await api(`/assessment-options/${b.id}`, { method: 'PATCH', body: { position: a.position === b.position ? a.position + dir : a.position } }); }); };
  const saveEdit = () => edit && run(async () => { await api(`/assessment-options/${edit.id}`, { method: 'PATCH', body: payload(kind, edit.name, edit.extra) }); setEdit(null); });
  const noun = kinds.find((k) => k.kind === kind)!.title.toLowerCase();
  return (
    <Modal title={title} onClose={onClose}>
      {kinds.length > 1 && <div className="vl-chips" style={{ marginBottom: 10 }}>{kinds.map((k) => <button key={k.kind} type="button" className={tab === k.kind ? 'on' : ''} onClick={() => { setTab(k.kind); setEdit(null); setErr(''); }}>{k.title}</button>)}</div>}
      <div className="small muted" style={{ marginBottom: 10 }}>Estas opciones aparecen en toda valoración nueva. Ordénalas, renómbralas u oculta las que no se usan.</div>
      <div className="mt-list">
        {list.map((o, i) => (
          <div key={o.id} className={'mt-row' + (o.active ? '' : ' off')}>
            <span className="mt-mv"><button type="button" aria-label="Subir" disabled={busy || i === 0} onClick={() => move(i, -1)}>▲</button><button type="button" aria-label="Bajar" disabled={busy || i === list.length - 1} onClick={() => move(i, 1)}>▼</button></span>
            {edit?.id === o.id ? (
              <span className="grow col" style={{ gap: 4 }}>
                <input className="input" autoFocus maxLength={40} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEdit(null); }} />
                {(UNIT_KINDS.includes(kind) || kind === 'criterion') && <input className="input" placeholder={ph} value={edit.extra} onChange={(e) => setEdit({ ...edit, extra: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && saveEdit()} />}
              </span>
            ) : <span className="grow">{o.name}{extraOf(o) && <small className="muted"> · {extraOf(o)}</small>}</span>}
            <button type="button" className="btn sm" disabled={busy} onClick={() => (edit?.id === o.id ? saveEdit() : setEdit({ id: o.id, name: o.name, extra: extraOf(o) }))}>{edit?.id === o.id ? 'Guardar' : 'Editar'}</button>
            <button type="button" className={'btn sm' + (o.active ? '' : ' primary')} disabled={busy} onClick={() => run(() => api(`/assessment-options/${o.id}`, { method: 'PATCH', body: { active: !o.active } }))}>{o.active ? 'Ocultar' : 'Mostrar'}</button>
          </div>))}
      </div>
      {!kinds.find((k) => k.kind === kind)?.noAdd && <div className="col" style={{ gap: 6, marginTop: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <input className="input grow" maxLength={40} placeholder={`Nuevo: ${noun}`} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim().length > 1 && add()} />
          <button type="button" className="btn primary" disabled={busy || name.trim().length < 2 || (kind === 'criterion' && !extra.trim())} onClick={add}>Agregar</button>
        </div>
        {(UNIT_KINDS.includes(kind) || kind === 'criterion') && <input className="input" placeholder={ph} value={extra} onChange={(e) => setExtra(e.target.value)} />}
      </div>}
      <div className="small muted" style={{ marginTop: 10 }}>Ocultar una opción no borra los datos ya guardados en las valoraciones de las pacientes.</div>
      <Err msg={err} />
    </Modal>
  );
}
const Gear = ({ on, label }: { on: () => void; label: string }) => <button type="button" className="btn sm vl-gear" title={label} aria-label={label} onClick={on}>⚙</button>;

function AssessmentForm({ patientId, row, first, onClose, onSaved }: { patientId: string; row: any | null; first: boolean; onClose: () => void; onSaved: () => void }) {
  const { user, can } = useAuth();
  const lock = !!user?.physiotherapistId && !can('absences', 'create');
  const [f, setF] = useState<Form>(() => toForm(row, first, lock ? user!.physiotherapistId! : ''));
  const [physios, setPhysios] = useState<any[]>([]); const [treats, setTreats] = useState<any[]>([]);
  const [files, setFiles] = useState<Record<string, File>>({}); const [prev, setPrev] = useState<Record<string, string>>({});
  const [zone, setZone] = useState(f.zones[0] ?? ''); const [comp, setComp] = useState(Object.values(f.comp).some(Boolean));
  const [addPh, setAddPh] = useState<string | null>(null); const phRef = useRef<{ key: string; label: string } | null>(null); const phInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [adding, setAdding] = useState<string | null>(null); const [addErr, setAddErr] = useState('');
  const [opts, setOpts] = useState<Opt[]>([]); const [cfgOpt, setCfgOpt] = useState<{ title: string; kinds: KindCfg[] } | null>(null);
  const loadOpts = async () => { const r = await api('/assessments/meta/options'); setOpts(r.options); };
  useEffect(() => { loadOpts().catch((e) => setErr(e.message)); }, []); // eslint-disable-line
  const ofk = (k: string) => opts.filter((o) => o.kind === k);
  const actk = (k: string) => ofk(k).filter((o) => o.active);
  const canCfg = can('catalog', 'edit');
  const [cat, setCat] = useState<{ types: MType[]; suggestions: { name: string; uses: number }[] } | null>(null); const [cfg, setCfg] = useState(false);
  const loadCat = async () => { const r = await api('/assessments/meta/measure-types'); setCat(r); setF((x) => ({ ...x, rows: mergeRows(x.rows, r.types) })); };
  useEffect(() => { loadCat().catch((e) => setErr(e.message)); }, []); // eslint-disable-line
  useEffect(() => {
    api('/physiotherapists', { query: { active: true, limit: 200 } }).then((r) => setPhysios(r.data)).catch(() => {});
    api('/treatments', { query: { active: true, limit: 500 } }).then((r) => setTreats(r.data)).catch(() => {});
  }, []);
  useEffect(() => { if (!zone || !f.zones.includes(zone)) setZone(f.zones[0] ?? ''); }, [f.zones]); // eslint-disable-line
  const up = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const bmi = useMemo(() => { const w = Number(f.weight), h = Number(f.height); return w > 0 && h > 0 ? (w / Math.pow(h / 100, 2)).toFixed(1) : ''; }, [f.weight, f.height]);
  const toggleZone = (z: string) => setF((x) => { const on = x.zones.includes(z); return { ...x, zones: on ? x.zones.filter((q) => q !== z) : [...x.zones, z], zoneEval: on ? x.zoneEval : { ...x.zoneEval, [z]: x.zoneEval[z] ?? blankEval() } }; });
  const ev = (k: string, v: string) => setF((x) => ({ ...x, zoneEval: { ...x.zoneEval, [zone]: { ...(x.zoneEval[zone] ?? blankEval()), [k]: v } } }));
  const E = f.zoneEval[zone] ?? blankEval();
  const pick = (k: string, file?: File | null) => {
    if (!file) return;
    if (!/^image\//.test(file.type)) { setErr('La fotografía debe ser una imagen (jpg, png o webp)'); return; }
    setErr(''); setFiles((x) => ({ ...x, [k]: file })); setPrev((x) => ({ ...x, [k]: URL.createObjectURL(file) }));
  };
  const startExtra = (key: string, label: string) => {
    const l = label.trim().replace(/\s+/g, ' ').slice(0, 40); if (l.length < 2) { setErr('Escriba qué foto es (ej. Lateral izquierdo)'); return; }
    const dup = slots.find((x) => x.name.toLowerCase() === l.toLowerCase());
    if (dup) { setErr('Ya hay una foto con ese nombre en esta valoración'); return; }
    setErr(''); phRef.current = { key, label: l }; phInput.current?.click();
  };
  const onExtraFile = (file?: File | null) => {
    const t = phRef.current; phRef.current = null; if (!file || !t) return;
    pick(t.key, file);
    if (t.key.startsWith('x_')) setF((x) => ({ ...x, photoLabels: { ...x.photoLabels, [t.key]: t.label } }));
    setAddPh(null);
  };
  const clearPhoto = (k: string) => {
    if (k.startsWith('x_')) setF((x) => { const l = { ...x.photoLabels }; delete l[k]; return { ...x, photoLabels: l }; }); setFiles((x) => { const n = { ...x }; delete n[k]; return n; }); setPrev((x) => { const n = { ...x }; delete n[k]; return n; }); setF((x) => { const p = { ...x.photos }; delete p[k]; return { ...x, photos: p }; }); };
  const hasRow = (n: string) => f.rows.some((r) => r.name.toLowerCase() === n.toLowerCase());
  const addZone = (n0: string) => {
    const n = n0.trim().replace(/\s+/g, ' '); if (n.length < 2) return;
    if (hasRow(n)) { setAddErr('Esa zona ya está en la lista.'); return; }
    const known = (cat?.types ?? []).find((t) => t.name.toLowerCase() === n.toLowerCase());   // si ya existe en el catálogo (aunque esté oculta) se usa esa
    up({ rows: [...f.rows, { name: known?.name ?? n, value: '' }] }); setAddErr(''); setAdding(null);
  };
  const hidden = (cat?.types ?? []).filter((t) => !t.active && !hasRow(t.name) && t.name.toLowerCase().includes((adding ?? '').trim().toLowerCase()));
  const objectives = actk('objective').map((o) => o.name);
  const zoneNames = [...actk('zone').map((o) => o.name), ...f.zones.filter((z) => !actk('zone').some((o) => o.name === z))];
  const vitals = [...actk('vital'), ...ofk('vital').filter((o) => !o.active && f.vitals[o.key])];
  const criteria = [...actk('criterion'), ...ofk('criterion').filter((o) => !o.active && Object.values(f.zoneEval).some((e) => e[o.key]))];
  const extraSlots = Object.keys(f.photoLabels).filter((k) => !ofk('photo').some((o) => o.key === k)).map((k) => ({ id: k, key: k, name: f.photoLabels[k] } as Opt));
  const slots = [...actk('photo'), ...ofk('photo').filter((o) => !o.active && (f.photos[o.key] || files[o.key])), ...extraSlots];
  const freePhotoOpts = ofk('photo').filter((o) => !o.active && !f.photos[o.key] && !files[o.key]);
  const anyPhoto = slots.some((o) => files[o.key] || f.photos[o.key]);

  async function save() {
    setErr('');
    if (!f.assessedOn) return setErr('La fecha es obligatoria');
    for (const o of [...ofk('skin'), ...ofk('pain')]) { const v = f.scales[o.key]; if (v !== undefined && v !== '' && !o.unit && (Number(String(v).replace(',', '.')) < 0 || Number(String(v).replace(',', '.')) > 10)) return setErr(`${o.name} va de 0 a 10.`); }
    if (Object.keys(files).length && !f.photoConsent) return setErr('Para guardar fotografías debe marcar la autorización de la paciente.');
    setBusy(true);
    try {
      const num = (v: string) => (v === '' ? null : Number(String(v).replace(',', '.')));
      const body: any = {
        patientId, type: f.type, assessedOn: f.assessedOn, physiotherapistId: f.physiotherapistId || null, nextReviewDate: f.nextReviewDate || null, conclusion: f.conclusion,
        details: {
          objective: f.objective, zones: f.zones, vitals: f.vitals,
          track: f.track, scales: Object.fromEntries(Object.entries(f.scales).filter(([, v]) => v !== '').map(([k, v]) => [k, num(v)])), faceZones: f.faceZones, texts: f.texts,
          weight: f.track === 'body' ? num(f.weight) : null, height: f.track === 'body' ? num(f.height) : null, rows: f.track === 'body' ? f.rows.map((r) => ({ name: r.name, value: num(r.value) })) : [], zoneEval: f.track === 'body' ? f.zoneEval : {},
          photoConsent: f.photoConsent, photos: f.photos, photoLabels: f.photoLabels, treatmentId: f.treatmentId || null, sessions: num(f.sessions),
          comp: { fat: num(f.comp.fat), muscle: num(f.comp.muscle), visceral: num(f.comp.visceral), water: num(f.comp.water) },
        },
      };
      let saved: any = row ? await api(`/assessments/${row.id}`, { method: 'PATCH', body }) : await api('/assessments', { method: 'POST', body });
      if (Object.keys(files).length) {   // las fotos se suben una vez guardada la valoración y quedan también en «Fotografías»
        const photos = { ...(saved.details?.photos ?? f.photos) };
        for (const sl of slots) {
          const k = sl.key, label = sl.name; const file = files[k]; if (!file) continue;
          const fd = new FormData(); fd.set('file', file); fd.set('patientId', patientId); fd.set('kind', 'photo'); fd.set('stage', f.type === 'initial' ? 'before' : f.type === 'final' ? 'after' : 'during'); fd.set('bodyArea', label); fd.set('takenAt', f.assessedOn);
          fd.set('title', `Valoración ${fmtDate(f.assessedOn)} · ${label}`);
          const up = await upload('/patient-files/upload', fd); photos[k] = up.id;
        }
        saved = await api(`/assessments/${saved.id}`, { method: 'PATCH', body: { details: { ...body.details, photos } } });
      }
      onSaved();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const photosSec = (n: number) => (
        <Sec n={n} t="Fotografías iniciales" right={canCfg ? <Gear label="Configurar posiciones de fotografía" on={() => setCfgOpt({ title: 'Fotografías', kinds: [{ kind: 'photo', title: 'Posiciones' }] })} /> : null}>
          <label className="vl-chk"><input type="checkbox" checked={f.photoConsent} onChange={(e) => up({ photoConsent: e.target.checked })} /> Autorización de la paciente registrada</label>
          <div className="vl-ph">
            {slots.map((sl) => {
              const k = sl.key, lbl = sl.name; const id = f.photos[k];
              return (
                <div key={k} className={'vl-slot' + (prev[k] || id ? ' has' : '')}>
                  {prev[k] ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={prev[k]} alt={lbl} /> : id ? <AuthImage id={id} alt={lbl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
                  {!(prev[k] || id) ? <label><Cam /><b>{lbl}</b><span>Agregar fotografía</span><input type="file" accept="image/*" hidden onChange={(e) => { pick(k, e.target.files?.[0]); e.target.value = ''; }} /></label>
                    : <><i>{lbl}</i><button type="button" className="vl-x" aria-label={`Quitar foto ${lbl}`} onClick={() => clearPhoto(k)}>✕</button></>}
                </div>
              );
            })}
            {slots.length < 12 && addPh === null && <button type="button" className="vl-slot vl-plus" onClick={() => { setAddPh(''); setErr(''); }}><b>+</b><span>Otra foto</span></button>}
          </div>
          <input ref={phInput} type="file" accept="image/*" hidden onChange={(e) => { onExtraFile(e.target.files?.[0]); e.target.value = ''; }} />
          {addPh !== null && (
            <div className="vl-add">
              <div className="small"><b>¿Qué foto es?</b></div>
              {freePhotoOpts.length > 0 && <div className="vl-chips" style={{ margin: '6px 0 8px' }}>{freePhotoOpts.map((o) => <button key={o.id} type="button" onClick={() => startExtra(o.key, o.name)}>+ {o.name}</button>)}</div>}
              <div className="small muted">{freePhotoOpts.length > 0 ? 'Si no está, escríbala' : 'Escríbala'} (queda solo en esta valoración)</div>
              <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                <input className="input grow" autoFocus maxLength={40} placeholder="Ej. Lateral izquierdo" value={addPh} onChange={(e) => setAddPh(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); startExtra('x_' + Math.random().toString(36).slice(2, 9), addPh); } if (e.key === 'Escape') setAddPh(null); }} />
                <button type="button" className="btn sm primary" disabled={addPh.trim().length < 2} onClick={() => startExtra('x_' + Math.random().toString(36).slice(2, 9), addPh)}>Elegir foto</button>
                <button type="button" className="btn sm" onClick={() => setAddPh(null)}>Cancelar</button>
              </div>
            </div>)}
          {anyPhoto && !f.photoConsent && <div className="small" style={{ color: 'var(--warn)' }}>Marque la autorización para guardar las fotografías.</div>}
        </Sec>
  );
  const conclSec = (n: number) => (
        <Sec n={n} t="Conclusión y plan">
          <label className="vl-block"><b>Conclusión de la valoración</b><textarea className="input" rows={3} maxLength={2000} value={f.conclusion} onChange={(e) => up({ conclusion: e.target.value })} /></label>
          <div className="vl-g2" style={{ marginTop: 10 }}>
            <label><b>Tratamiento propuesto</b><Select className="input" value={f.treatmentId} onChange={(e) => up({ treatmentId: e.target.value })}><option value="">Seleccionar tratamiento</option>{treats.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></label>
            <label><b>Sesiones estimadas</b><input className="input" type="number" min={1} max={100} placeholder="-" value={f.sessions} onChange={(e) => up({ sessions: e.target.value })} /></label>
          </div>
        </Sec>
  );
  const track = f.track;
  const tracks = [...actk('track'), ...ofk('track').filter((o) => !o.active && o.key === track)];
  const skinItems = [...actk('skin'), ...ofk('skin').filter((o) => !o.active && f.scales[o.key])];
  const painItems = [...actk('pain'), ...ofk('pain').filter((o) => !o.active && f.scales[o.key])];
  const faceItems = [...actk('facezone'), ...ofk('facezone').filter((o) => !o.active && f.faceZones[o.key])];
  const mobItems = [...actk('mobility'), ...ofk('mobility').filter((o) => !o.active && f.texts[o.key])];
  const setScale = (k: string, v: string) => setF((x) => ({ ...x, scales: { ...x.scales, [k]: v } }));
  const scaleSec = (n: number, t: string, kind: string, items: Opt[], head: string) => (
    <Sec n={n} t={t} right={canCfg ? <Gear label={`Configurar ${t.toLowerCase()}`} on={() => setCfgOpt({ title: t, kinds: [{ kind, title: t }] })} /> : null}>
      <table className="vl-t"><thead><tr><th>{head}</th><th>Valor ({items.some((o) => o.unit) ? '0–10 o unidad' : '0–10'})</th></tr></thead>
        <tbody>{items.map((o) => <tr key={o.id}><td>{o.name}{o.unit ? <small className="muted"> ({o.unit})</small> : null}</td>
          <td><input className="input" inputMode="decimal" aria-label={o.name} placeholder={o.unit ? o.unit : '0 a 10'} value={f.scales[o.key] ?? ''} onChange={(e) => setScale(o.key, e.target.value)} /></td></tr>)}</tbody></table>
      {!items.length && <div className="vl-hint">No hay datos activos. Use el engranaje para agregarlos.</div>}
      <div className="small muted" style={{ marginTop: 6 }}><i>Escala de 0 (sin problema) a 10 (muy marcado). Completar solo lo evaluado por el profesional.</i></div>
    </Sec>
  );
  return (
    <div className="vl">
      <div className="vl-top">
        <b>{row ? 'Editar valoración' : 'Nueva valoración'}</b>
      </div>

      <section className="vl-sec vl-track">
        <h4><span>Tipo de valoración</span>{canCfg ? <Gear label="Renombrar o mostrar tipos de valoración" on={() => setCfgOpt({ title: 'Tipos de valoración', kinds: [{ kind: 'track', title: 'Tipos', noAdd: true }] })} /> : null}</h4>
        <div className="vl-chips vl-tracks">{tracks.map((o) => <button key={o.key} type="button" className={track === o.key ? 'on' : ''} onClick={() => up({ track: o.key })}>{o.name}</button>)}</div>
        <div className="small muted">Define los datos que se toman desde el punto 3. Los puntos 1 y 2, las fotografías y la conclusión están en todos los tipos.</div>
      </section>

      <Sec n={1} t="Datos y objetivo" right={canCfg ? <Gear label="Configurar objetivos y zonas a evaluar" on={() => setCfgOpt({ title: 'Datos y objetivo', kinds: [{ kind: 'objective', title: 'Objetivos' }, { kind: 'zone', title: 'Zonas a evaluar' }] })} /> : null}>
        <div className="vl-g3">
          <label>Fecha<input className="input" type="date" value={f.assessedOn} onChange={(e) => up({ assessedOn: e.target.value })} /></label>
          <label>Profesional<Select className="input" value={f.physiotherapistId} disabled={lock} onChange={(e) => up({ physiotherapistId: e.target.value })}><option value="">— sin asignar —</option>{physios.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</Select></label>
          <label>Etapa<Select className="input" value={f.type} onChange={(e) => up({ type: e.target.value })}><option value="initial">Inicial</option><option value="periodic">Periódica</option><option value="final">Final (al terminar el tratamiento o paquete)</option></Select></label>
          <label>Objetivo<Select className="input" value={f.objective} onChange={(e) => up({ objective: e.target.value })}><option value="">Seleccionar objetivo…</option>{f.objective && !objectives.includes(f.objective) && <option value={f.objective}>{f.objective}</option>}{objectives.map((o) => <option key={o} value={o}>{o}</option>)}</Select></label>
          <div className="vl-zones"><span>Zonas a evaluar</span><div>{zoneNames.map((z) => <button key={z} type="button" className={f.zones.includes(z) ? 'on' : ''} onClick={() => toggleZone(z)}>{f.zones.includes(z) ? '✓ ' : ''}{z}</button>)}</div></div>
        </div>
      </Sec>

      <Sec n={2} t="Signos vitales" right={canCfg ? <Gear label="Configurar signos vitales" on={() => setCfgOpt({ title: 'Signos vitales', kinds: [{ kind: 'vital', title: 'Signos vitales' }] })} /> : null}>
        <div className="vl-g4">
          {vitals.map((o) => <label key={o.id}>{o.name}<Unit value={f.vitals[o.key] ?? ''} on={(v) => up({ vitals: { ...f.vitals, [o.key]: v } })} unit={o.unit ?? ''} {...(o.key === 'pa' ? { placeholder: '120/80', maxLength: 7 } : { maxLength: 20 })} /></label>)}
          {!vitals.length && <div className="vl-hint" style={{ gridColumn: '1/-1' }}>No hay signos vitales activos.</div>}
        </div>
      </Sec>

      <div className="vl-cols">
{track === 'body' && <>
        <Sec n={3} t="Medidas corporales" right={can('catalog', 'edit') ? <button type="button" className="btn sm vl-gear" title="Configurar zonas" aria-label="Configurar zonas" onClick={() => setCfg(true)}>⚙</button> : null}>
          <div className="vl-g3">
            <label>Peso<Unit value={f.weight} on={(v) => up({ weight: v })} unit="kg" /></label>
            <label>Estatura<Unit value={f.height} on={(v) => up({ height: v })} unit="cm" /></label>
            <label><span className="vl-lbl">IMC <small className="muted">Cálculo automático</small></span><Unit value={bmi} on={() => {}} unit="kg/m²" readOnly /><small className="muted vl-fx">IMC = peso (kg) / estatura (m)²</small></label>
          </div>
          <div style={{ height: 8 }} />
          <table className="vl-t"><thead><tr><th>Zona</th><th>Valor (cm)</th></tr></thead>
            <tbody>{f.rows.map((r, i) => (
              <tr key={i}><td>{(cat?.types ?? []).some((t) => t.active && t.name.toLowerCase() === r.name.toLowerCase()) ? r.name : <span className="row" style={{ gap: 4, flexWrap: 'wrap' }}>{r.name}{!(cat?.types ?? []).some((t) => t.name.toLowerCase() === r.name.toLowerCase()) && <span className="vl-own">Solo esta valoración</span>}<button type="button" className="btn link" aria-label={`Quitar ${r.name}`} onClick={() => up({ rows: f.rows.filter((_, j) => j !== i) })}>✕</button></span>}</td>
                <td><input className="input" inputMode="decimal" aria-label={r.name} value={r.value} onChange={(e) => up({ rows: f.rows.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} /></td></tr>))}</tbody></table>
          <div className="row between" style={{ marginTop: 8 }}>
            <span className="small muted"><i>Registrar siempre en los mismos puntos de referencia.</i></span>
            {adding === null && <button type="button" className="btn link" onClick={() => { setAdding(''); setAddErr(''); }}>+ Agregar zona</button>}
          </div>
          {adding !== null && (
            <div className="vl-add">
              {hidden.length > 0 && <><div className="small"><b>Zonas disponibles</b> <span className="muted">— toque una para usarla</span></div><div className="vl-chips" style={{ margin: '6px 0 10px' }}>{hidden.map((t) => <button key={t.id} type="button" onClick={() => addZone(t.name)}>+ {t.name}</button>)}</div></>}
              <div className="small"><b>¿No está la zona?</b> <span className="muted">Escríbala y se agrega solo a esta valoración</span></div>
              <div className="row" style={{ gap: 6, marginTop: 6 }}>
                <input className="input grow" autoFocus maxLength={40} placeholder="Ej. Muslo derecho" value={adding} onChange={(e) => { setAdding(e.target.value); setAddErr(''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addZone(adding); } if (e.key === 'Escape') setAdding(null); }} />
                <button type="button" className="btn sm primary" disabled={adding.trim().length < 2} onClick={() => addZone(adding)}>Agregar</button>
                <button type="button" className="btn sm" onClick={() => setAdding(null)}>Cancelar</button>
              </div>
              {addErr && <div className="small" style={{ color: 'var(--danger)', marginTop: 4 }}>{addErr}</div>}
            </div>)}
        </Sec>

        <Sec n={4} t="Evaluación por zona" right={canCfg ? <Gear label="Configurar criterios de evaluación" on={() => setCfgOpt({ title: 'Evaluación por zona', kinds: [{ kind: 'criterion', title: 'Criterios' }] })} /> : null}>
          {!f.zones.length ? <div className="vl-hint">Elija en «Zonas a evaluar» las zonas que se revisarán.</div> : (
            <>
              <div className="vl-rw"><span>Zona</span><Select className="input" value={zone} onChange={(e) => setZone(e.target.value)}>{f.zones.map((z) => <option key={z} value={z}>{z}</option>)}</Select></div>
              {criteria.map((c) => <div key={c.id} className="vl-rw"><span>{c.name}</span><Chips opts={['Sin evaluar', ...c.options]} v={E[c.key] ?? ''} on={(v) => ev(c.key, v)} /></div>)}
              <label style={{ display: 'block', marginTop: 8 }}><b>Observaciones de la zona</b><textarea className="input" rows={3} maxLength={1000} placeholder="Piel, estrías, cicatrices o molestias…" value={E.notes ?? ''} onChange={(e) => ev('notes', e.target.value)} /></label>
              <div className="small muted"><i>Completar solo lo evaluado por el profesional.</i></div>
            </>
          )}
        </Sec>
        {photosSec(5)}
        {conclSec(6)}
        </>}
        {track === 'face' && <>
        {scaleSec(3, 'Evaluación de la piel', 'skin', skinItems, 'Aspecto')}
        <Sec n={4} t="Evaluación por zona facial" right={canCfg ? <Gear label="Configurar zonas faciales" on={() => setCfgOpt({ title: 'Zonas faciales', kinds: [{ kind: 'facezone', title: 'Zonas faciales' }] })} /> : null}>
          {faceItems.map((o) => <div key={o.id} className="vl-rw"><span>{o.name}</span><Chips opts={['Sin evaluar', 'Leve', 'Moderada', 'Marcada']} v={f.faceZones[o.key] ?? ''} on={(v) => up({ faceZones: { ...f.faceZones, [o.key]: v } })} /></div>)}
          {!faceItems.length && <div className="vl-hint">No hay zonas faciales activas.</div>}
          <div className="small muted"><i>Completar solo lo evaluado por el profesional.</i></div>
        </Sec>
        {photosSec(5)}
        {conclSec(6)}
        </>}
        {track === 'therapy' && <>
        {scaleSec(3, 'Dolor y tensión', 'pain', painItems, 'Dato')}
        <Sec n={4} t="Movilidad y zonas tratadas" right={canCfg ? <Gear label="Configurar movilidad y zonas" on={() => setCfgOpt({ title: 'Movilidad y zonas tratadas', kinds: [{ kind: 'mobility', title: 'Datos' }] })} /> : null}>
          {mobItems.map((o) => <label key={o.id} className="vl-block" style={{ marginBottom: 8 }}><b>{o.name}</b><input className="input" maxLength={300} value={f.texts[o.key] ?? ''} onChange={(e) => up({ texts: { ...f.texts, [o.key]: e.target.value } })} /></label>)}
          {!mobItems.length && <div className="vl-hint">No hay datos activos.</div>}
        </Sec>
        {photosSec(5)}
        {conclSec(6)}
        </>}
        {track === 'none' && <>
        {photosSec(3)}
        {conclSec(4)}
        </>}
      </div>

      {comp && track === 'body' && (
        <Sec n={7} t="Composición corporal (opcional)">
          <div className="vl-g4">
            <label>Grasa corporal<Unit value={f.comp.fat} on={(v) => up({ comp: { ...f.comp, fat: v } })} unit="%" /></label>
            <label>Masa muscular<Unit value={f.comp.muscle} on={(v) => up({ comp: { ...f.comp, muscle: v } })} unit="kg" /></label>
            <label>Grasa visceral<Unit value={f.comp.visceral} on={(v) => up({ comp: { ...f.comp, visceral: v } })} unit="nivel" /></label>
            <label>Agua corporal<Unit value={f.comp.water} on={(v) => up({ comp: { ...f.comp, water: v } })} unit="%" /></label>
          </div>
        </Sec>
      )}
      {cfgOpt && <OptionsModal title={cfgOpt.title} kinds={cfgOpt.kinds} opts={opts} onChange={loadOpts} onClose={() => setCfgOpt(null)} />}
      {cfg && cat && <MeasureTypesModal types={cat.types} suggestions={cat.suggestions} onChange={loadCat} onClose={() => setCfg(false)} />}
      <Err msg={err} />
      <div className="vl-foot">
        {track === 'body' ? <button type="button" className="btn link" onClick={() => setComp(!comp)}>{comp ? '− Quitar composición corporal' : '+ Composición corporal'} <span className="muted">(opcional)</span></button> : <span />}
        <div className="row" style={{ gap: 10 }}><button type="button" className="btn" onClick={onClose} disabled={busy}>Cancelar</button><button type="button" className="btn primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar valoración'}</button></div>
      </div>
    </div>
  );
}

/* ───── Detalle de una valoración guardada ───── */
function Detail({ r, treatName, opts }: { r: any; treatName: (id: string) => string; opts: Opt[] }) {
  const d = r.details ?? {}; const v = d.vitals ?? {};
  const line = (l: string, x: any) => (x === null || x === undefined || x === '' ? null : <div key={l}><span className="muted">{l}:</span> {x}</div>);
  const nm = (kind: string, key: string) => opts.find((o) => o.kind === kind && o.key === key)?.name ?? key;
  const ze = Object.entries(d.zoneEval ?? {}).filter(([, e]: any) => Object.entries(e).some(([, x]) => x));
  const photos = Object.keys(d.photos ?? {}).map((k) => [k, d.photoLabels?.[k] ?? nm('photo', k)] as [string, string]);
  const bmi = d.weight && d.height ? (d.weight / Math.pow(d.height / 100, 2)).toFixed(1) : null;
  const vit = Object.entries(v).map(([k, x]) => line(nm('vital', k), x !== '' && x != null && `${x}${opts.find((o) => o.kind === 'vital' && o.key === k)?.unit ? ' ' + opts.find((o) => o.kind === 'vital' && o.key === k)!.unit : ''}`)).filter(Boolean);
  const med = [line('Peso', d.weight && `${d.weight} kg`), line('Estatura', d.height && `${d.height} cm`), line('IMC', bmi), ...(d.rows ?? []).map((x: any) => line(x.name, `${x.value} cm`))].filter(Boolean);
  return (
    <div className="vl-det">
      <div className="vl-dg">
        <div><h5>Signos vitales</h5>{vit.length ? vit : <span className="muted">Sin registrar</span>}</div>
        <div><h5>Medidas</h5>{med.length ? med : <span className="muted">Sin registrar</span>}</div>
        <div><h5>Plan</h5>{line('Tratamiento propuesto', d.treatmentId && treatName(d.treatmentId))}{line('Sesiones estimadas', d.sessions)}{!d.treatmentId && !d.sessions && <span className="muted">Sin registrar</span>}</div>
      </div>
      {ze.length > 0 && <div><h5>Evaluación por zona</h5><div className="vl-ze">{ze.map(([z, e]: any) => <div key={z}><b>{z}</b><div className="small">{Object.entries(e).filter(([k, x]) => k !== 'notes' && x).map(([k, x]) => `${nm('criterion', k)}: ${String(x).toLowerCase()}`).join(' · ') || '—'}</div>{e.notes && <div className="small muted">{e.notes}</div>}</div>)}</div></div>}
      {d.comp && Object.values(d.comp).some((x) => x !== null && x !== '') && <div><h5>Composición corporal</h5><div className="small">{[d.comp.fat != null && `Grasa ${d.comp.fat}%`, d.comp.muscle != null && `Masa muscular ${d.comp.muscle} kg`, d.comp.visceral != null && `Grasa visceral ${d.comp.visceral}`, d.comp.water != null && `Agua ${d.comp.water}%`].filter(Boolean).join(' · ')}</div></div>}
      {photos.length > 0 && <div className="vl-ph small">{photos.map(([k, l]) => <div key={k} className="vl-slot has"><AuthImage id={d.photos[k]} alt={l} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /><i>{l}</i></div>)}</div>}
    </div>
  );
}

/* ───── Comparar valoraciones ───── */
const AF: [string, string, string?][] = [['type', 'Tipo'], ['assessedOn', 'Fecha'], ['objective', 'Objetivo'], ['diagnosis', 'Conclusión'], ['weight', 'Peso', 'kg'], ['bmi', 'IMC']];
const delta = (a: any, b: any, unit = '') => {
  const x = Number(a), y = Number(b);
  if (a == null || b == null || a === '' || b === '' || !Number.isFinite(x) || !Number.isFinite(y)) return <span className="muted">—</span>;
  const d = Math.round((y - x) * 10) / 10;
  if (d === 0) return <span className="muted">Sin cambio</span>;
  return <b className={d < 0 ? 'cmp-dn' : 'cmp-up'}>{d < 0 ? '▼' : '▲'} {d > 0 ? '+' : '−'}{Math.abs(d)}{unit ? ' ' + unit : ''}</b>;
};
function Compare({ rows, onClose }: { rows: any[]; onClose: () => void }) {
  const [a, setA] = useState(rows.length > 1 ? rows[rows.length - 1].id : ''); const [b, setB] = useState(rows.length > 1 ? rows[0].id : '');
  const A = rows.find((x) => x.id === a), B = rows.find((x) => x.id === b);
  const sel = (v: string, set: (x: string) => void) => <Select className="input" value={v} onChange={(e) => set(e.target.value)}><option value="">— elegir —</option>{rows.map((r) => <option key={r.id} value={r.id}>{fmtDate(r.assessedOn)} · {L.assessment[r.type]}</option>)}</Select>;
  const raw = (r: any, k: string) => {
    const d = r?.details ?? {};
    if (k === 'objective') return d.objective ?? r?.goals; if (k === 'weight') return d.weight;
    if (k === 'bmi') return d.weight && d.height ? Number((d.weight / Math.pow(d.height / 100, 2)).toFixed(1)) : null; return r?.[k];
  };
  const show = (r: any, k: string) => { if (k === 'type') return L.assessment[r?.type]; if (k === 'assessedOn' || k === 'nextReviewDate') return fmtDate(r?.[k]); return raw(r, k); };
  const NUM = ['weight', 'bmi'];
  const names = Array.from(new Set(rows.flatMap((r) => (r.details?.rows ?? []).map((x: any) => x.name)))) as string[];
  const val = (r: any, n: string) => r?.details?.rows?.find((x: any) => x.name === n)?.value;
  const txt = (A: any, B: any, k: string) => { if (!A || !B || ['type', 'assessedOn'].includes(k)) return <span className="muted">—</span>; return String(show(A, k) ?? '') === String(show(B, k) ?? '') ? <span className="muted">Sin cambio</span> : <span className="muted">Distinto</span>; };
  return (
    <Modal title="Comparar valoraciones" onClose={onClose} wide>
      {rows.length < 2 ? <Empty>Se necesitan al menos 2 valoraciones</Empty> : (
        <div className="cmp-wrap"><table className="t cmp">
          <colgroup><col style={{ width: '20%' }} /><col style={{ width: '27%' }} /><col style={{ width: '27%' }} /><col style={{ width: '26%' }} /></colgroup>
          <thead><tr><th /><th>{sel(a, setA)}</th><th>{sel(b, setB)}</th><th>Cambio</th></tr></thead>
          <tbody>{AF.map(([k, l, u]) => <tr key={k}><td><b>{l}</b></td><td>{A ? show(A, k) || '—' : ''}</td><td>{B ? show(B, k) || '—' : ''}</td><td>{A && B ? (NUM.includes(k) ? delta(raw(A, k), raw(B, k), u) : txt(A, B, k)) : ''}</td></tr>)}
            {names.map((n) => <tr key={n}><td><b>{n} (cm)</b></td><td>{A ? val(A, n) ?? '—' : ''}</td><td>{B ? val(B, n) ?? '—' : ''}</td><td>{A && B ? delta(val(A, n), val(B, n), 'cm') : ''}</td></tr>)}</tbody></table></div>
      )}
    </Modal>
  );
}


/** Cobro (opcional) de la valoración: crea su recibo de pago con el pago. Solo para quien puede cobrar; el monto lo ve quien tiene acceso a ventas. */
function ChargePanel({ r, note, canCharge, onDone }: { r: any; note?: any; canCharge: boolean; onDone: () => void }) {
  const [on, setOn] = useState(false); const [amount, setAmount] = useState(''); const [method, setMethod] = useState('cash'); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const paid = !!r.saleNoteId && (!note || note.status !== 'cancelled');
  if (paid) {
    if (!note) return null;   // sin acceso a ventas: no se muestra monto
    const pay = (note.payments ?? [])[0];
    return (
      <div className="vl-cobro"><div className="row" style={{ gap: 10, flexWrap: 'wrap' }}><b>Cobro de la valoración</b><span className="vl-opt ok">Cobrada</span>
        <span className="small">{money(note.total)}{pay ? ` · ${pay.method === 'qr' ? 'QR' : 'Efectivo'}` : ''} · {note.number}</span></div></div>
    );
  }
  if (!canCharge) return null;
  async function pay() {
    setErr('');
    const n = Number(String(amount).replace(',', '.'));
    if (!(n > 0)) return setErr('Indique el costo de la valoración.');
    setBusy(true);
    try { await api(`/assessments/${r.id}/charge`, { method: 'POST', body: { amount: n, method } }); onDone(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="vl-cobro">
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}><b>Cobro de la valoración</b><span className="vl-opt">Opcional</span>{r.saleNoteId && <span className="vl-opt bad">Cobro anulado</span>}</div>
      <div className="vl-cobro-r">
        <label className="vl-sw"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /><i /><span>Cobrar valoración</span></label>
        {on && <>
          <label className="vl-f"><span>Costo</span><input className="input" inputMode="decimal" placeholder="Bs 0,00" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="vl-f"><span>Forma de pago</span><Select className="input" value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">Efectivo</option><option value="qr">QR</option></Select></label>
          <button type="button" className="btn primary" disabled={busy} onClick={pay}>{busy ? 'Registrando…' : 'Registrar pago'}</button>
        </>}
      </div>
      <Err msg={err} />
    </div>
  );
}

type Owned = { value: string; label: string; code: string; sessions: string; pkg: boolean; live?: boolean };
/** Selector de lo que el paciente adquirió: paquetes y tratamientos sueltos, con buscador */
function OwnedPicker({ items, value, onChange, patientName }: { items: Owned[]; value: string; onChange: (v: string) => void; patientName?: string }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [pos, setPos] = useState({ left: 0, top: 0, width: 360, max: 380 });
  const btn = useRef<HTMLButtonElement>(null); const box = useRef<HTMLDivElement>(null);
  const place = () => { const r = btn.current?.getBoundingClientRect(); if (!r) return; const below = window.innerHeight - r.bottom - 12; const up = r.top - 12; const flip = below < 260 && up > below; setPos({ left: r.left, width: Math.max(r.width, 340), top: flip ? Math.max(8, r.top - 6 - Math.min(380, up)) : r.bottom + 6, max: Math.min(380, flip ? up : below) }); };
  useEffect(() => {
    if (!open) return;
    place();
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc); window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const f = items.filter((i) => !q.trim() || norm(`${i.label} ${i.code}`).includes(norm(q.trim())));
  const groups: [string, string, Owned[]][] = [['Paquetes', 'ti-box', f.filter((i) => i.pkg)], ['Tratamientos sueltos', 'ti-flower', f.filter((i) => !i.pkg)]];
  const cur = items.find((i) => i.value === value);
  return (
    <div className="op">
      <button ref={btn} type="button" className={'input op-btn' + (open ? ' open' : '')} aria-haspopup="listbox" aria-expanded={open} onClick={() => { setQ(''); setOpen(!open); }}>
        <span className={cur ? '' : 'muted'}>{cur ? cur.label : 'Seleccionar servicio'}</span><i aria-hidden="true">{open ? '⌃' : '⌄'}</i>
      </button>
      {open && <div ref={box} className="op-dd" style={{ left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.max }} role="listbox">
        {patientName && <div className="op-pt">{patientName}</div>}
        <input className="input op-q" autoFocus placeholder="Buscar por nombre o código" value={q} onChange={(e) => setQ(e.target.value)} />
        {groups.filter(([, , l]) => l.length).map(([g, ic, l]) => <div key={g}>
          <div className="op-g"><span aria-hidden="true">{g === 'Paquetes' ? '▣' : '✿'}</span>{g}</div>
          {l.map((i) => <div key={i.value} role="option" aria-selected={i.value === value} className={'op-o' + (i.value === value ? ' on' : '')} onClick={() => { onChange(i.value); setOpen(false); }}>
            <div><b>{i.label}</b>{i.code && <small>{i.code}</small>}</div><span className="op-n">{i.sessions}</span>
          </div>)}
        </div>)}
        {!f.length && <div className="op-e">{items.length ? `Sin resultados para «${q}»` : 'Este paciente aún no tiene tratamientos ni paquetes comprados.'}</div>}
      </div>}
    </div>
  );
}

export function AssessmentsTab({ patientId, data, reload }: TabProps) {
  const { can } = useAuth();
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const [form, setForm] = useState<{ row: any | null } | null>(null); const [cmp, setCmp] = useState(false); const [open, setOpen] = useState<string>('');
  const [treats, setTreats] = useState<any[]>([]); const [allOpts, setAllOpts] = useState<Opt[]>([]);
  useEffect(() => { api('/assessments/meta/options').then((r) => setAllOpts(r.options)).catch(() => {}); }, [form]);
  const canView = can('sales', 'view'); const canCharge = can('sales', 'create');
  const [sess, setSess] = useState<any[]>([]); const [notes, setNotes] = useState<Record<string, any>>({});
  const [pts, setPts] = useState<any[]>([]); const [linking, setLinking] = useState(''); const [linkVal, setLinkVal] = useState(''); const [linkBusy, setLinkBusy] = useState(false);
  const [ev, setEv] = useState<any[]>([]); const [srcCtl, setSrcCtl] = useState(''); const [linkAdd, setLinkAdd] = useState(false);
  useEffect(() => { api('/patient-treatments', { query: { patientId } }).then((r) => setPts(r.data)).catch(() => {}); }, [patientId]);
  const pkgLabel = (x: any) => { const pk = x.package; return x.packageId ? ((pk?.code && pk?.name?.includes(pk.code) ? pk.name : [pk?.code, pk?.name].filter(Boolean).join(' · ')) || 'Paquete') : 'Tratamiento suelto'; };
  // Lo que el paciente adquirió: un paquete (se elige completo) o un tratamiento suelto
  const keyOf = (x: any) => (x.packageId ? `pk:${x.saleNoteId ?? ''}|${x.packageId}` : `pt:${x.id}`);   // cada compra de un paquete es una opción distinta
  const owned = useMemo<Owned[]>(() => {
    const m = new Map<string, any[]>(); for (const x of pts) { const k = keyOf(x); m.set(k, [...(m.get(k) ?? []), x]); }
    const ses = (n: number) => `${n === 1 ? '1 sesión' : `${n} sesiones`}`;
    return [...m.entries()].map(([value, l]) => { const pkg = value.startsWith('pk:'); const used = l.reduce((a, x) => a + x.usedSessions, 0), tot = l.reduce((a, x) => a + x.totalSessions, 0);
      return { value, pkg, label: pkg ? String(l[0].package?.name ?? 'Paquete').split(' · ')[0].replace(/\s*\(?(PAQ|PP)-\d+\)?\s*$/i, '') : (l[0].treatment?.name ?? 'Tratamiento'), code: pkg ? (l[0].package?.code ?? '') : (l[0].treatment?.code ?? ''), sessions: `${used} de ${ses(tot)}`, live: l.some((x) => ['active', 'in_progress'].includes(x.status) && x.usedSessions < x.totalSessions && (!x.expiresAt || String(x.expiresAt).slice(0, 10) >= todayStr())) }; })
      .map((o, _i, all) => { const dup = o.pkg && all.filter((z) => z.pkg && z.label === o.label).length > 1; const st = dup ? pts.find((y) => keyOf(y) === o.value)?.startDate : null; return st ? { ...o, code: `${o.code ? `${o.code} · ` : ''}comprado el ${fmtDate(st)}` } : o; })
      .sort((a, b) => Number(b.pkg) - Number(a.pkg));
  }, [pts]);   // eslint-disable-line react-hooks/exhaustive-deps
  const linkKey = (d: any) => d?.linkedPackageId ? (d.linkedSaleNoteId !== undefined && d.linkedSaleNoteId !== null ? `pk:${d.linkedSaleNoteId}|${d.linkedPackageId}` : (() => { const x = pts.find((y) => y.packageId === d.linkedPackageId); return x ? keyOf(x) : `pk:|${d.linkedPackageId}`; })()) : d?.linkedPtId ? `pt:${d.linkedPtId}` : '';
  const ptName = (d: any) => { const o = owned.find((y) => y.value === linkKey(d)); return o ? (o.pkg ? `${o.code ? `${o.code} · ` : ''}${o.label} (paquete)` : `${o.label}${o.code ? ` · ${o.code}` : ''} · Tratamiento suelto`) : null; };
  const noteOfKey = (k: string) => (k.startsWith('pk:') ? (k.slice(3).split('|')[0] || null) : k.startsWith('pt:') ? (pts.find((y) => y.id === k.slice(3))?.saleNoteId ?? null) : null);
  const saveLink = async (r: any) => {
    setLinkBusy(true); setErr('');
    try {
      const nid = noteOfKey(linkVal); const prevIds: string[] = r.details?.linkedSaleNoteIds ?? (r.details?.linkedSaleNoteId ? [r.details.linkedSaleNoteId] : []);
      const ids = r.type === 'initial' && linkAdd ? [...new Set([...prevIds, ...(nid ? [nid] : [])])] : nid ? [nid] : [];
      const d: any = { ...(r.details ?? {}), linkedPtId: linkVal.startsWith('pt:') ? linkVal.slice(3) : null, linkedPackageId: linkVal.startsWith('pk:') ? linkVal.slice(3).split('|')[1] : null, linkedSaleNoteId: linkVal.startsWith('pk:') ? (linkVal.slice(3).split('|')[0] || null) : null, linkedSaleNoteIds: ids };
      if (linkAdd && r.type === 'initial') { d.linkedPtId = r.details?.linkedPtId ?? d.linkedPtId; d.linkedPackageId = r.details?.linkedPackageId ?? d.linkedPackageId; d.linkedSaleNoteId = r.details?.linkedSaleNoteId ?? d.linkedSaleNoteId; }
      if (r.type === 'final' && srcCtl) {   // la valoración final reutiliza las medidas y fotos de un control de la misma compra (por referencia)
        const c = ev.find((x) => x.id === srcCtl);
        if (c) { d.sourceMeasurementId = c.id; d.photos = { ...(r.details?.photos ?? {}), ...(c.photos ?? {}) }; d.photoLabels = { ...(r.details?.photoLabels ?? {}), ...Object.fromEntries(Object.keys(c.photos ?? {}).map((k, i) => [k, `Foto del control · sesión ${c.sessionNumber ?? ''} (${i + 1})`])) }; }
      }
      await api(`/assessments/${r.id}`, { method: 'PATCH', body: { details: d } }); setLinking(''); setLinkVal(''); setSrcCtl(''); setLinkAdd(false); load(); loadEv();
    } catch (e: any) { setErr(e.message); }
    setLinkBusy(false);
  };
  const loadEv = useCallback(() => { if (can('measurements', 'view')) api('/measurements/evolution', { query: { patientId } }).then((r: any) => setEv(r.data ?? [])).catch(() => {}); }, [patientId]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadEv(); }, [loadEv]);
  const pIds = useMemo(() => purchaseIds(pts), [pts]);
  const buys = (d: any): string[] => (d?.linkedSaleNoteIds?.length ? d.linkedSaleNoteIds : d?.linkedSaleNoteId ? [d.linkedSaleNoteId] : []);
  const load = useCallback(() => api('/assessments', { query: { patientId, limit: 200 } }).then(async (r) => {
    setRows(r.data);
    if (canView) { const out: Record<string, any> = {}; await Promise.all(r.data.filter((x: any) => x.saleNoteId).map((x: any) => api(`/sales/${x.saleNoteId}`).then((n) => { out[x.saleNoteId] = n; }).catch(() => {}))); setNotes(out); }
  }).catch((e) => setErr(e.message)), [patientId, canView]);
  useEffect(() => { if (can('sessions', 'view')) api('/sessions', { query: { patientId, limit: 500 } }).then((r) => setSess(r.data)).catch(() => {}); }, [patientId]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Sesión a la que sirve de referencia la valoración: la primera del tratamiento vinculado desde la fecha de la valoración
  const refOf = (r: any) => { const k = linkKey(r.details); if (!k) return null; const ids = new Set(pts.filter((y) => keyOf(y) === k).map((y: any) => y.id)); if (!ids.size) return null; const x = sess.filter((q) => ids.has(q.patientTreatmentId) && String(q.sessionAt).slice(0, 10) >= String(r.assessedOn)).sort((a, b) => +new Date(a.sessionAt) - +new Date(b.sessionAt))[0]; return x?.sessionNumber ? { n: x.sessionNumber as number } : null; };
  useEffect(() => { load(); api('/treatments', { query: { limit: 500 } }).then((r) => setTreats(r.data)).catch(() => {}); }, [load]);
  const treatName = (id: string) => treats.find((t) => t.id === id)?.name ?? '—';
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (form) topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [form]);

  if (form) return <div ref={topRef}><AssessmentForm patientId={patientId} row={form.row} first={!rows?.length} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); reload(); }} /></div>;
  // N.º de valoración de este paciente: 1.ª, 2.ª… (por fecha) del total
  const ordOf = new Map<string, number>([...(rows ?? [])].sort((x, y) => String(x.assessedOn).localeCompare(String(y.assessedOn)) || String(x.createdAt).localeCompare(String(y.createdAt))).map((x, i) => [x.id, i + 1] as [string, number]));
  return (
    <div className="card">
      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Valoraciones{!!rows?.length && <span className="tab-n" aria-label={`${rows.length} registradas`}>{rows.length}</span>}</h3>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={() => setCmp(true)} disabled={(rows?.length ?? 0) < 2}>Comparar valoraciones</button>
          {can('assessments', 'create') && <button className="btn primary" onClick={() => setForm({ row: null })}>+ Nueva valoración</button>}
        </div>
      </div>
      <Err msg={err} />
      {rows && !rows.length && <Empty>Aún no hay valoraciones registradas</Empty>}
      {!!rows?.length && <div className="vl-th" aria-hidden="true"><span>Código</span><span>Fecha</span><span>Tipo</span><span>Etapa</span><span>Valoración</span><span>Profesional</span><span>Acciones</span></div>}
      <div className="vl-list">
        {(rows ?? []).map((r) => {
          const d = r.details ?? {}; const isOpen = open === r.id; const ref = refOf(r); const note = r.saleNoteId ? notes[r.saleNoteId] : undefined;
          const charged = !!r.saleNoteId && (!canView || (note && note.status !== 'cancelled'));
          const meas = ((d.rows ?? []) as { name: string; value: number }[]).filter((m) => m.name && m.value != null);
          return (
            <div key={r.id} className="vl-item">
              <div className="vl-row" onClick={() => setOpen(isOpen ? '' : r.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(isOpen ? '' : r.id)}>
                <div className="vl-c1">{r.code && <span className="vl-code">{r.code}</span>}</div>
                <div className="vl-c2"><b>{fmtDate(r.assessedOn)}</b><small className="muted">Valoración {ordOf.get(r.id)} de {(rows ?? []).length}</small></div>
                <div className="vl-c3"><span className="vl-kind">{allOpts.find((o) => o.kind === 'track' && o.key === (d.track ?? 'body'))?.name ?? ({ body: 'Reducción corporal', face: 'Facial y piel', therapy: 'Terapéutico y relajación', none: 'Sin medición' } as Record<string, string>)[d.track ?? 'body']}</span></div>
                <div className="vl-c35"><Pill value={r.type === 'initial' ? 'info' : r.type === 'final' ? 'ok' : 'mute'} label={L.assessment[r.type]} /></div>
                <div className="vl-c4"><b>{d.objective || r.goals || 'Sin objetivo'}</b>{(d.zones ?? []).length > 0 && <span className="muted small"> · {(d.zones as string[]).join(', ')}</span>}
                  {r.diagnosis && <div className="muted small vl-clip">{r.diagnosis}</div>}
                  <div className="vl-links">
                    {ptName(d) ? <span className="vl-svc">{ptName(d)}</span> : <span className="vl-none">Sin servicio vinculado</span>}
                    {(r.type === 'initial' || r.type === 'final') && buys(d).length > 0 && <span className="vl-ref">{r.type === 'initial' ? 'Medición inicial de' : 'Medición final de'}: {buys(d).map((n) => { const p = pIds.byNote.get(n); return p ? `ID ${p.id}` : '—'; }).join(', ')}</span>}
                    {r.type === 'final' && d?.sourceMeasurementId && <span className="vl-ref">Reutiliza el control de la sesión {ev.find((x) => x.id === d.sourceMeasurementId)?.sessionNumber ?? '—'}</span>}
                    {r.type === 'initial' && can('assessments', 'edit') && linking !== r.id && buys(d).length > 0 && <button type="button" className="vl-lnk" onClick={(e) => { e.stopPropagation(); setLinking(r.id); setLinkVal(''); setLinkAdd(true); }}>Usar también en otra compra</button>}
                    {can('assessments', 'edit') && linking !== r.id && <button type="button" className="vl-lnk" onClick={(e) => { e.stopPropagation(); setLinking(r.id); setLinkVal(linkKey(d)); setLinkAdd(false); setSrcCtl(''); }}>{linkKey(d) ? 'Cambiar vínculo' : 'Vincular tratamiento o paquete'}</button>}
                    {linking === r.id && <span className="vl-linkbox" onClick={(e) => e.stopPropagation()}>
                      <div className="op-lbl"><span>Tratamiento o paquete</span><OwnedPicker items={owned.filter((o) => o.live || o.value === linkKey(d) || r.type === 'final')} value={linkVal} onChange={setLinkVal} patientName={data?.patient?.fullName} /></div>
                      {r.type === 'initial' && <div className="small muted">Solo sirve si es reciente (máx. 60 días respecto de la compra). Si es más antigua, registre una valoración nueva o tome el control en la sesión 1.</div>}
                      {r.type === 'final' && (() => { const nid = noteOfKey(linkVal); const cs = ev.filter((x) => !x.annulled && nid && x.saleNoteIds.includes(nid) && (x.role === 'control' || x.role === 'final')); return cs.length ? (
                        <div className="op-lbl"><span>Reutilizar un control de esta compra (opcional)</span><Select className="input" value={srcCtl} onChange={(e) => setSrcCtl(e.target.value)}><option value="">No reutilizar</option>{cs.map((x) => <option key={x.id} value={x.id}>{`Control sesión ${x.sessionNumber ?? '—'} · ${fmtDate(x.measuredOn)}${x.weight ? ` · ${x.weight} kg` : ''}`}</option>)}</Select></div>) : null; })()}
                      {(owned.some((o) => o.live) || r.type === 'final') && <button type="button" className="btn primary sm" disabled={linkBusy || !linkVal} onClick={() => saveLink(r)}>Guardar</button>}
                      <button type="button" className="btn sm" onClick={() => setLinking('')}>Cancelar</button>
                    </span>}
                    {ref && <span className="vl-ref">Referencia para sesión {ref.n}</span>}
                  </div></div>
                <div className="vl-c5 small">{r.physiotherapist?.fullName ?? '—'}</div>
                <div className="vl-c6">{can('assessments', 'edit') && <button type="button" className="btn sm" onClick={(e) => { e.stopPropagation(); setForm({ row: r }); }}>✎ Editar</button>}<span className="muted">{isOpen ? '▴' : '▾'}</span></div>
              </div>
              {isOpen && <>
                {(canCharge || (canView && r.saleNoteId)) && <ChargePanel r={r} note={note} canCharge={canCharge} onDone={() => { load(); reload(); }} />}
                {(meas.length > 0 || ref) && (
                  <div className="vl-meas"><b>{r.type === 'initial' ? 'Medidas iniciales' : r.type === 'final' ? 'Medidas finales' : 'Medidas'}</b>
                    <span className="vl-meas-t">{meas.length ? meas.map((m) => `${m.name} ${m.value} cm`).join(' · ') : '—'}</span>
                    {canView && <span className={'vl-opt' + (charged ? ' ok' : '')}>{charged ? 'Valoración cobrada' : 'Valoración sin costo'}</span>}
                    {ref && <button type="button" className="btn sm" onClick={() => window.dispatchEvent(new CustomEvent('patient-tab', { detail: 'sessions' }))}>Ver sesión {ref.n}</button>}
                  </div>
                )}
                <Detail r={r} treatName={treatName} opts={allOpts} />{can('assessments', 'edit') && <div className="right" style={{ padding: '0 14px 12px' }}><button className="btn sm" onClick={() => setForm({ row: r })}>Editar valoración</button></div>}</>}
            </div>
          );
        })}
      </div>
      {cmp && rows && <Compare rows={rows} onClose={() => setCmp(false)} />}
    </div>
  );
}
