'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { Icon } from './Icon';

export type CtlState = { on: boolean; v: Record<string, string>; files: { file: File; url: string }[] };
export const emptyCtl = (): CtlState => ({ on: false, v: {}, files: [] });
const FIELDS: [string, string][] = [['weight', 'Peso (kg)'], ['waist', 'Cintura (cm)'], ['abdomen', 'Abdomen (cm)'], ['hip', 'Cadera (cm)'], ['arms', 'Brazos (cm)'], ['legs', 'Piernas (cm)']];
const MAX_PHOTO = 5 * 1024 * 1024;

/** ¿El control trae algún dato? (si está vacío no se crea nada) */
export const ctlHasData = (c: CtlState) => c.on && (Object.entries(c.v).some(([k, x]) => (k.startsWith('x:') || FIELDS.some(([f]) => f === k)) && String(x ?? '').trim()) || String(c.v.extraText ?? '').trim() || String(c.v.notes ?? '').trim() || c.files.length > 0);

/** Cuerpo `control` que recibe el registro de sesión */
export function ctlBody(c: CtlState) {
  if (!ctlHasData(c)) return undefined;
  const extra: Record<string, number> = {};
  String(c.v.extraText ?? '').split(',').forEach((p) => { const [k, x] = p.split(':'); if (k && x && !isNaN(Number(x.replace(',', '.')))) extra[k.trim()] = Number(x.replace(',', '.')); });
  Object.entries(c.v).forEach(([k, x]) => { if (k.startsWith('x:') && String(x ?? '').trim() && !isNaN(Number(String(x).replace(',', '.')))) extra[k.slice(2)] = Number(String(x).replace(',', '.')); });
  return { ...Object.fromEntries(FIELDS.map(([k]) => [k, String(c.v[k] ?? '').trim()])), extra, notes: String(c.v.notes ?? '').trim() };
}

/** Bloque «Control de medidas» del registro de sesión. Sirve en cualquier sesión, incluida la 1ª y la última. */
export function SessionControl({ patientId, saleNoteId, purchaseLabel, n, total, isLast, canPhoto, value, onChange, locked, sectionNo }: {
  patientId: string; saleNoteId: string | null; purchaseLabel: string; n: number; total: number; isLast: boolean; canPhoto: boolean;
  value: CtlState; onChange: (c: CtlState) => void; locked?: string; sectionNo: number;
}) {
  const [hasInitial, setHasInitial] = useState<boolean | null>(null);
  const [linked, setLinked] = useState<string | null>(null); const [pickT, setPickT] = useState('body'); const [cat, setCat] = useState<any[]>([]); const [catErr, setCatErr] = useState(false); const [baseNames, setBaseNames] = useState<string[]>([]);
  const [pre, setPre] = useState<{ v: Record<string, string>; code: string } | null>(null); const preDone = useRef(false);
  const [err, setErr] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!saleNoteId) { setHasInitial(false); return; }
    api('/measurements/evolution', { query: { patientId } }).then((r: any) => {
      setLinked(r.tracks?.[saleNoteId] ?? null);
      const mine = (r.data ?? []).filter((x: any) => !x.annulled && x.saleNoteIds?.includes(saleNoteId));
      const ini = mine.find((x: any) => x.role === 'initial') ?? mine.find((x: any) => x.role === 'control') ?? null;
      // Sesión 1: los datos de la valoración inicial vinculada se cargan por defecto en el control
      const vi = mine.find((x: any) => x.role === 'initial');
      if (vi) {
        const v: Record<string, string> = {};
        FIELDS.forEach(([k]) => { if (vi[k] != null) v[k] = String(vi[k]); });
        Object.entries(vi.extra ?? {}).forEach(([k, x]) => { if (x !== null && x !== '') v['x:' + k] = String(x); });
        setPre(Object.keys(v).length ? { v, code: vi.assessmentCode ?? '' } : null);
      } else setPre(null);
      setBaseNames(ini ? Object.entries(ini.extra ?? {}).filter(([, v]) => v !== null && v !== '').map(([k]) => k) : []);
      setHasInitial((r.data ?? []).some((x: any) => !x.annulled && x.saleNoteIds?.includes(saleNoteId) && (x.role === 'initial' || x.role === 'control' || x.role === 'final')));
    }).catch(() => setHasInitial(null));
  }, [patientId, saleNoteId]);
  const track = linked ?? pickT;
  /** Campos: las medidas tomadas en la valoración inicial de esta compra; si aún no hay, las del catálogo activo */
  const kindK = track === 'face' ? 'skin' : 'pain';
  const items: any[] = baseNames.length ? baseNames.map((n) => ({ id: n, name: n, unit: cat.find((o) => o.kind === kindK && o.name === n)?.unit ?? null })) : cat.filter((o) => o.active && o.kind === kindK);   // el tipo lo define la valoración vinculada; sin ella se elige aquí
  const TT: Record<string, string> = { body: 'Control de medidas', face: 'Evaluación de la piel', therapy: 'Evaluación de dolor y tensión', none: 'Observaciones y fotografías' };
  useEffect(() => {
    if (track !== 'face' && track !== 'therapy') { setCat([]); return; }
    setCatErr(false);
    api('/assessments/meta/options').then((r: any) => setCat(r.options ?? [])).catch(() => { setCat([]); setCatErr(true); });
  }, [track]);
  useEffect(() => {
    if (n === 1 && value.on && pre && !preDone.current && !Object.keys(value.v).length) { preDone.current = true; onChange({ ...value, v: { ...pre.v } }); }
  }, [value.on, pre, n]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: string, x: string) => onChange({ ...value, v: { ...value.v, [k]: x } });
  function add(list: FileList | null) {
    if (!list) return; setErr('');
    const ok: { file: File; url: string }[] = [];
    for (const file of Array.from(list)) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setErr('Solo se aceptan fotografías JPG, PNG o WEBP.'); continue; }
      if (file.size > MAX_PHOTO) { setErr(`«${file.name}» pesa más de 5 MB.`); continue; }
      ok.push({ file, url: URL.createObjectURL(file) });
    }
    onChange({ ...value, files: [...value.files, ...ok].slice(0, 6) }); if (ref.current) ref.current.value = '';
  }
  const first = n === 1;
  return (
    <section className="sf-sec sc-box">
      <div className="row between wrap">
        <h3><i>{sectionNo}</i> {TT[track] ?? TT.body} (opcional)</h3>
        <label className="pr-chk" style={{ margin: 0 }}><input type="checkbox" checked={value.on} disabled={!!locked} onChange={(e) => onChange({ ...value, on: e.target.checked })} /> {track === 'body' ? 'Registrar control en esta sesión' : 'Registrar evaluación en esta sesión'}</label>
      </div>
      <div className="sc-ctx">
        <span className="pill info">{purchaseLabel}</span><span className="pill">Sesión {n} de {total}</span>
        {isLast && <span className="pill ok">Última sesión · se sugiere el control final</span>}
      </div>
      {locked && <div className="sc-note warn">{locked}</div>}
      {linked === null && saleNoteId && !locked && (
        <div className="sc-note">Esta compra no tiene valoración vinculada, por eso no se conoce su tipo de seguimiento. Elija qué se evalúa (lo ideal es vincular la valoración inicial desde Valoraciones):
          <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>{([['body', 'Reducción corporal'], ['face', 'Facial y piel'], ['therapy', 'Terapéutico y relajación'], ['none', 'Sin medición']] as [string, string][]).map(([k, l]) => <button key={k} type="button" className={`pill${pickT === k ? ' info' : ''}`} style={{ cursor: 'pointer', border: 0 }} onClick={() => { setPickT(k); onChange({ ...value, v: {} }); }}>{l}</button>)}</div>
        </div>
      )}
      {!value.on && !locked && (
        <div className="small muted">
          {isLast ? 'Es la última sesión de esta compra: conviene tomar el control final para comparar con la medición inicial.'
            : first && hasInitial === false ? 'Esta compra aún no tiene medición inicial. Si toma el control en esta sesión, quedará como «Medición inicial (tomada en la sesión 1, sin valoración)».'
            : 'Registre medidas, fotos u observaciones de esta sesión para ver la evolución de esta compra.'}
        </div>
      )}
      {value.on && !locked && (
        <>
          {first && pre && <div className="sc-note">Datos de la <b>valoración inicial{pre.code ? ` ${pre.code}` : ''}</b> cargados por defecto: confirme o ajuste. Se guardan como el control de la sesión 1.</div>}
          {first && hasInitial === false && <div className="sc-note">Esta compra no tiene valoración inicial vinculada: este control se tomará como <b>medición inicial</b> (sesión 1, sin valoración).</div>}
          {isLast && <div className="sc-note">Este control se tomará como <b>control final</b> de la compra. Luego puede vincularlo a la valoración final desde Valoraciones.</div>}
          {track === 'body' && <>
          <div className="sc-grid">
            {FIELDS.map(([k, l]) => (
              <div key={k}><label className="f">{l}</label><input className="input" type="number" step="0.1" min="0" inputMode="decimal" value={value.v[k] ?? ''} onChange={(e) => set(k, e.target.value)} /></div>
            ))}
          </div>
          <div><label className="f">Otras medidas</label><input className="input" placeholder="Muslo: 55, Pantorrilla: 36" value={value.v.extraText ?? ''} onChange={(e) => set('extraText', e.target.value)} /><small className="muted">Formato nombre: valor, separadas por coma</small></div></>}
          {(track === 'face' || track === 'therapy') && <div className="sc-grid">
            {items.map((o) => <div key={o.id}><label className="f">{o.name}{o.unit ? ` (${o.unit})` : ' (0–10)'}</label><input className="input" type="number" step="0.1" min="0" max={o.unit ? 300 : 10} inputMode="decimal" value={value.v['x:' + o.name] ?? ''} onChange={(e) => set('x:' + o.name, e.target.value)} /></div>)}
          </div>}
          {(track === 'face' || track === 'therapy') && <>
            {!items.length && <div className="sc-note warn">{catErr ? 'No se pudo cargar la lista de medidas.' : `No hay ${track === 'face' ? 'medidas de piel' : 'medidas de dolor y tensión'} configuradas.`} Puede escribirlas abajo en «Otras medidas» o configurarlas con el engranaje en Valoraciones.</div>}
            <div><label className="f">{items.length ? 'Otras medidas' : 'Medidas'}</label><input className="input" placeholder={track === 'face' ? 'Flacidez: 4, Manchas: 3' : 'Dolor: 5, Nivel de tensión: 6'} value={value.v.extraText ?? ''} onChange={(e) => set('extraText', e.target.value)} /><small className="muted">Formato nombre: valor, separadas por coma</small></div>
          </>}
          {track === 'none' && <div className="small muted">Esta compra no lleva medidas: solo observaciones y fotografías.</div>}
          <div><label className="f">Observaciones del control</label><textarea className="input" rows={2} maxLength={1000} value={value.v.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></div>
          {canPhoto && (
            <div className="sf-photos">
              <label className="sf-drop"><Icon name="eye" size={20} /><span><b>Fotografías del control (opcional)</b><small>JPG, PNG o WEBP · máx. 5 MB</small></span>
                <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => add(e.target.files)} /></label>
              {value.files.map((p, i) => <div key={p.url} className="sf-thumb"><img src={p.url} alt={`Foto del control ${i + 1}`} /><button type="button" aria-label="Quitar fotografía" onClick={() => { URL.revokeObjectURL(p.url); onChange({ ...value, files: value.files.filter((_, j) => j !== i) }); }}>✕</button></div>)}
            </div>
          )}
          {err && <div className="err">{err}</div>}
        </>
      )}
    </section>
  );
}
