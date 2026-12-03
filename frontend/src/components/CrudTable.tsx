'use client';
import { Icon } from '@/components/Icon';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, upload } from '@/lib/api';
import { avatarUrl } from '@/components/Avatar';
import { ServicePicker } from '@/components/ServicePicker';
import { useAuth } from '@/lib/auth';
import { toLocalInput } from '@/lib/format';
import { Empty, Err, Modal } from './ui';
import { PhoneInput } from './Phone';
import { isValidE164, normalizeLegacy } from '@/lib/phone';
import { Select } from '@/components/Select';

export interface FieldDef {
  name: string; label: string;
  type?: 'text' | 'textarea' | 'number' | 'date' | 'datetime' | 'select' | 'checkbox' | 'email' | 'password' | 'tags' | 'phone' | 'photo' | 'service';
  /** type 'photo': a qué registro pertenece la foto */ avatar?: 'patients' | 'physiotherapists' | 'users' | 'products';
  required?: boolean; options?: { value: string; label: string }[];
  optionsFrom?: { endpoint: string; label: (r: any) => string; params?: Record<string, any>; value?: string };
  full?: boolean; step?: string; placeholder?: string; help?: string; default?: any;
  /** solo en creación */ createOnly?: boolean;
  /** no se dibuja (lo maneja otro componente de `notes`), pero sigue en los datos */ hidden?: boolean; requiredMsg?: string; searchable?: boolean; searchPlaceholder?: string; /** se dibuja después del bloque `notes` */ after?: boolean;
}
export interface Column { key: string; label: string; render?: (row: any) => React.ReactNode; right?: boolean }

export function useOptions(f: FieldDef) {
  const [opts, setOpts] = useState(f.options ?? []);
  const key = JSON.stringify(f.optionsFrom?.params ?? {}) + (f.optionsFrom?.endpoint ?? '');
  useEffect(() => {
    if (!f.optionsFrom) return;
    api(`/${f.optionsFrom.endpoint}`, { query: { limit: 1000, ...f.optionsFrom.params } })
      .then((r) => setOpts((r.data ?? r).map((x: any) => ({ value: x[f.optionsFrom!.value || 'id'], label: f.optionsFrom!.label(x) }))))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return opts;
}

function PhotoPicker({ f, value, onChange, row }: { f: FieldDef; value: any; onChange: (v: any) => void; row?: any }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => { if (!value?.file) { setPreview(null); return; } const u = URL.createObjectURL(value.file); setPreview(u); return () => URL.revokeObjectURL(u); }, [value?.file]);
  const existing = !value?.remove && row?.id ? avatarUrl(f.avatar!, row.id, row.photoAt) : null;
  const shown = preview ?? existing;
  const name = row ? (row.fullName ?? `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim()) : '';
  return (
    <div className="photo-pick">
      <span className="avatar" style={{ width: 72, height: 72, fontSize: 26 }}>{shown ? <img src={shown} alt="" /> : (name ? name.split(' ').filter(Boolean).slice(0, 2).map((x: string) => x[0]).join('').toUpperCase() : <Icon name="patients" size={28} />)}</span>
      <div className="stack" style={{ gap: 6 }}>
        <label className="btn sm">{shown ? 'Cambiar foto' : 'Subir foto'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) onChange({ file }); e.target.value = ''; }} /></label>
        {shown && <button type="button" className="btn sm danger" onClick={() => onChange({ remove: true })}><Icon name="trash" size={15} /> Quitar</button>}
        <small className="muted">JPG, PNG o WEBP. Se recorta en cuadrado.</small>
      </div>
    </div>
  );
}

function FieldInput({ f, value, onChange, row, patientId }: { f: FieldDef; value: any; onChange: (v: any) => void; row?: any; patientId?: string }) {
  const opts = useOptions(f);
  const t = f.type || 'text';
  if (t === 'service') return <ServicePicker value={value} onChange={onChange} initialTreatmentId={row?.[f.name]} patientId={patientId} initialServices={row?.services} />;
  if (t === 'photo') return <PhotoPicker f={f} value={value} onChange={onChange} row={row} />;
  if (t === 'phone') return <PhoneInput value={value} onChange={onChange} required={f.required} placeholder={f.placeholder} />;
  if (t === 'textarea') return <textarea className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />;
  if (t === 'select') return (
    <Select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} required={f.required} searchable={f.searchable ?? opts.length > 6} searchPlaceholder={f.searchPlaceholder}>
      <option value="">— Seleccione —</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </Select>
  );
  if (t === 'checkbox') return <label className="row"><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {f.placeholder || 'Sí'}</label>;
  if (t === 'tags') return <input className="input" value={Array.isArray(value) ? value.join(', ') : value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="Separar con comas" />;
  const type = t === 'datetime' ? 'datetime-local' : t;
  return <input className="input" type={type} step={f.step} value={value ?? ''} required={f.required} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} autoComplete={t === 'password' ? 'new-password' : undefined} />;
}

export function FormModal({ title, fields, initial, onSubmit, onClose, submitLabel = 'Guardar', wide, notes, patientId }: {
  patientId?: string; title: string; fields: FieldDef[]; initial?: any; onSubmit: (data: any) => Promise<any>; onClose: () => void; submitLabel?: string; wide?: boolean; notes?: (values: any, set: (patch: any) => void) => React.ReactNode;
}) {
  const { user, can } = useAuth();
  const lockPhysio = !!user?.physiotherapistId && !can('absences', 'create');   // el fisioterapeuta solo agenda en su propio horario
  const editing = !!initial?.id;
  const shown = fields.filter((f) => !(editing && f.createOnly));
  const [v, setV] = useState<any>(() => {
    const o: any = {};
    for (const f of shown) {
      let val = initial?.[f.name] ?? (editing ? undefined : f.default);
      if (f.type === 'datetime' && val) val = toLocalInput(val);
      if (f.type === 'phone' && val) val = normalizeLegacy(val);
      if (f.type === 'select' && f.optionsFrom && initial?.[f.name] === undefined) val = f.default;
      if (lockPhysio && f.name === 'physiotherapistId') val = user!.physiotherapistId;
      o[f.name] = f.type === 'service' ? '' : (val ?? (f.type === 'checkbox' ? false : ''));
    }
    return o;
  });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const out: any = {}; let pendingNote = '';
      for (const f of shown) {
        if (f.type === 'photo') continue;
        let val = v[f.name];
        if (f.required && f.hidden && !val) throw new Error(f.requiredMsg || `Falta: ${f.label}`);
        if (f.type === 'service' && f.required && !editing && !val?.treatmentId) throw new Error(val ? 'Elija el servicio concreto de la cita.' : 'Elija el servicio de la cita.');
        if (f.type === 'service') { out[f.name] = val?.treatmentId || (editing ? null : undefined); if (val?.treatmentIds?.length) out.treatmentIds = val.treatmentIds; if (val?.patientTreatmentIds?.length) out.patientTreatmentIds = val.patientTreatmentIds; if (val?.note) pendingNote = val.note; continue; }
        if (f.type === 'number') val = val === '' ? null : Number(val);
        else if (f.type === 'datetime') val = val ? new Date(val).toISOString() : null;
        else if (f.type === 'tags') val = Array.isArray(val) ? val : String(val || '').split(',').map((s: string) => s.trim()).filter(Boolean);
        else if (val === '' && (f.type === 'date' || f.type === 'select' || f.type === undefined || f.type === 'text' || f.type === 'textarea' || f.type === 'email' || f.type === 'phone')) val = editing ? null : undefined;
        if (f.type === 'phone' && val && !isValidE164(val)) throw new Error(`${f.label}: el número es inválido o está incompleto para el país elegido.`);
        if (f.type === 'password' && !val) continue;
        out[f.name] = val;
      }
      if (pendingNote && !String(out.notes ?? '').includes(pendingNote)) out.notes = `${pendingNote}${out.notes ? `\n${out.notes}` : ''}`;
      const res = await onSubmit(out);
      for (const f of shown) {
        if (f.type !== 'photo' || !f.avatar) continue;
        const id = initial?.id ?? res?.id; const pv = v[f.name]; if (!id || !pv) continue;
        if (pv.file) { const fd = new FormData(); fd.append('file', pv.file); await upload(`/avatars/${f.avatar}/${id}`, fd); }
        else if (pv.remove && initial?.photoAt) await api(`/avatars/${f.avatar}/${id}`, { method: 'DELETE' });
      }
      onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  const renderField = (f: FieldDef) => (
    <div key={f.name} className={f.full || f.type === 'textarea' ? 'full' : ''}>
      {f.type === 'service'
        ? <div className="svc-lbl"><label className={'f' + (f.required ? ' req' : '')}>{f.label}</label><span className="svc-slot" /></div>
        : <label className={'f' + (f.required ? ' req' : '')}>{f.label}</label>}
      {lockPhysio && f.name === 'physiotherapistId'
        ? <div className="input" style={{ opacity: .85 }}>{user!.fullName} <span className="small muted">· solo en su propio horario</span></div>
        : <FieldInput f={f} row={initial} patientId={patientId ?? (typeof v.patientId === 'string' && v.patientId ? v.patientId : initial?.patientId)} value={v[f.name]} onChange={(x) => setV((p: any) => ({ ...p, [f.name]: x }))} />}
      {f.help && <div className="small muted">{f.help}</div>}
    </div>
  );
  return (
    <Modal title={title} onClose={onClose} wide={wide}>
      <form onSubmit={submit}>
        <div className="form">
          {shown.filter((f) => !f.hidden && !f.after).map(renderField)}
        </div>
        {notes?.({ ...v, id: initial?.id }, (patch) => setV((p: any) => ({ ...p, ...patch })))}
        {shown.some((f) => f.after) && <div className="form" style={{ marginTop: 14 }}>{shown.filter((f) => !f.hidden && f.after).map(renderField)}</div>}
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

export interface CrudTableProps {
  endpoint: string; module: string; columns: Column[]; fields?: FieldDef[];
  query?: Record<string, any>;                 // filtros fijos de listado
  /** filtro adicional en pantalla, sobre las filas ya cargadas */ rowFilter?: (row: any) => boolean;
  fixed?: Record<string, any>;                 // valores fijos al crear (p. ej. patientId)
  searchable?: boolean; filters?: { name: string; label: string; options: { value: string; label: string }[] }[];
  addLabel?: string; noun?: string; hideAdd?: boolean; allowEdit?: boolean; allowDelete?: boolean;
  rowActions?: (row: any, reload: () => void) => React.ReactNode;
  rowHref?: (row: any) => string;
  extraHeader?: React.ReactNode; onChange?: () => void; refreshKey?: any; emptyText?: string; wide?: boolean; formNotes?: (values: any, set: (patch: any) => void) => React.ReactNode;
  beforeSubmit?: (data: any, mode: 'create' | 'update') => any;
  /** se llama con el registro devuelto por el servidor después de CREAR */
  onCreated?: (row: any) => void;
  /** vista en tarjetas: si se indica, aparece el selector tarjetas/lista (se recuerda por `viewKey`) */
  cards?: { key: string; render: (row: any, h: { edit: () => void; remove: () => void; canEdit: boolean; canDel: boolean; reload: () => void }) => React.ReactNode };
}

export function CrudTable(p: CrudTableProps) {
  const { can } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [flt, setFlt] = useState<Record<string, string>>({});
  const [edit, setEdit] = useState<any | null | undefined>(undefined); // undefined=cerrado, null=nuevo
  const [err, setErr] = useState('');
  const qkey = JSON.stringify(p.query ?? {});
  const [view, setViewRaw] = useState<'grid' | 'list'>('grid');
  const vk = p.cards ? `${p.cards.key}-view` : '';
  useEffect(() => { if (!vk) return; try { const v = localStorage.getItem(vk); if (v === 'list' || v === 'grid') setViewRaw(v); } catch { /* sin almacenamiento */ } }, [vk]);
  const setView = (v: 'grid' | 'list') => { setViewRaw(v); try { localStorage.setItem(vk, v); } catch { /* sin almacenamiento */ } };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api(`/${p.endpoint}`, { query: { ...p.query, ...flt, search: search || undefined, limit: 200 } });
      setRows(r.data); setTotal(r.total); setErr('');
    } catch (e: any) { setErr(e.message); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.endpoint, qkey, search, JSON.stringify(flt), p.refreshKey]);

  useEffect(() => { const t = setTimeout(load, search ? 250 : 0); return () => clearTimeout(t); }, [load, search]);
  const reload = () => { load(); p.onChange?.(); };

  const canCreate = !p.hideAdd && can(p.module, 'create');
  const canEdit = (p.allowEdit ?? true) && can(p.module, 'edit');
  const canDel = (p.allowDelete ?? false) && can(p.module, 'delete');

  async function save(data: any) {
    const mode = edit?.id ? 'update' : 'create';
    const body = p.beforeSubmit ? p.beforeSubmit(data, mode) : data;
    let res: any;
    if (edit?.id) res = await api(`/${p.endpoint}/${edit.id}`, { method: 'PATCH', body });
    else { res = await api(`/${p.endpoint}`, { method: 'POST', body: { ...body, ...p.fixed } }); p.onCreated?.(res); }
    reload();
    return res;
  }
  async function remove(row: any) {
    if (!confirm('¿Eliminar este registro? Esta acción quedará registrada en auditoría.')) return;
    try { await api(`/${p.endpoint}/${row.id}`, { method: 'DELETE' }); reload(); } catch (e: any) { setErr(e.message); }
  }

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row wrap between">
        <div className="row wrap">
          {p.searchable && <input className="input" style={{ width: 260 }} placeholder="Buscar…" value={search} onChange={(e) => setSearch(e.target.value)} />}
          {p.filters?.map((f) => (
            <Select key={f.name} className="input" style={{ width: 'auto' }} value={flt[f.name] ?? ''} onChange={(e) => setFlt((x) => ({ ...x, [f.name]: e.target.value }))}>
              <option value="">{f.label}: todos</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          ))}
          {p.extraHeader}
          {p.cards && <div className="seg ico"><button className={view === 'grid' ? 'on' : ''} title="Ver en tarjetas" aria-label="Ver en tarjetas" onClick={() => setView('grid')}><Icon name="grid" size={17} /></button><button className={view === 'list' ? 'on' : ''} title="Ver en lista" aria-label="Ver en lista" onClick={() => setView('list')}><Icon name="list" size={17} /></button></div>}
        </div>
        {canCreate && <button className="btn primary" onClick={() => setEdit(null)}>+ {p.addLabel || 'Nuevo'}</button>}
      </div>
      <Err msg={err} />
      {p.cards && view === 'grid' ? (
        <>
          {(() => { const vis = p.rowFilter ? rows.filter(p.rowFilter) : rows; return vis.length
            ? <div className="pkg-grid">{vis.map((r) => <div key={r.id} style={{ display: 'contents' }}>{p.cards!.render(r, { edit: () => setEdit(r), remove: () => remove(r), canEdit, canDel, reload })}</div>)}</div>
            : !loading && <div className="card muted">{p.emptyText || 'Sin registros'}</div>; })()}
          {loading && !rows.length && <Empty>Cargando…</Empty>}
        </>
      ) : (
      <div className="table-wrap">
        <table className="t">
          <thead><tr>{p.columns.map((c) => <th key={c.key} className={c.right ? 'right' : ''}>{c.label}</th>)}<th className="right">{(canEdit || canDel || p.rowActions) ? 'Acciones' : ''}</th></tr></thead>
          <tbody>
            {(p.rowFilter ? rows.filter(p.rowFilter) : rows).map((r) => (
              <tr key={r.id} data-rid={r.id} className={p.rowHref ? 'click' : ''} onClick={() => p.rowHref && router.push(p.rowHref(r))}>
                {p.columns.map((c) => <td key={c.key} className={c.right ? 'right' : ''}>{c.render ? c.render(r) : (r[c.key] ?? '—')}</td>)}
                <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                  {p.rowActions?.(r, reload)}
                  {canEdit && <button className="btn link icon-edit" title="Editar" aria-label="Editar" onClick={() => setEdit(r)}><Icon name="pencil" size={16} /></button>}
                  {canDel && <button className="btn link icon-del" title="Eliminar" aria-label="Eliminar" onClick={() => remove(r)}><Icon name="trash" size={16} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !rows.length && <Empty>{p.emptyText || 'Sin registros'}</Empty>}
        {loading && !rows.length && <Empty>Cargando…</Empty>}
      </div>
      )}
      {total > rows.length && <div className="small muted">Mostrando {rows.length} de {total}. Use la búsqueda para acotar.</div>}
      {edit !== undefined && (
        <FormModal title={edit ? `Editar ${p.noun || 'registro'}` : `Nuevo ${p.noun || 'registro'}`} fields={p.fields ?? []} initial={edit ?? undefined} onSubmit={save} onClose={() => setEdit(undefined)} wide={p.wide} notes={p.formNotes} patientId={p.query?.patientId} />
      )}
    </div>
  );
}
