'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toLocalInput } from '@/lib/format';
import { Empty, Err, Modal } from './ui';

export interface FieldDef {
  name: string; label: string;
  type?: 'text' | 'textarea' | 'number' | 'date' | 'datetime' | 'select' | 'checkbox' | 'email' | 'password' | 'tags';
  required?: boolean; options?: { value: string; label: string }[];
  optionsFrom?: { endpoint: string; label: (r: any) => string; params?: Record<string, any>; value?: string };
  full?: boolean; step?: string; placeholder?: string; help?: string; default?: any;
  /** solo en creación */ createOnly?: boolean;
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

function FieldInput({ f, value, onChange }: { f: FieldDef; value: any; onChange: (v: any) => void }) {
  const opts = useOptions(f);
  const t = f.type || 'text';
  if (t === 'textarea') return <textarea className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />;
  if (t === 'select') return (
    <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} required={f.required}>
      <option value="">— Seleccione —</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
  if (t === 'checkbox') return <label className="row"><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {f.placeholder || 'Sí'}</label>;
  if (t === 'tags') return <input className="input" value={Array.isArray(value) ? value.join(', ') : value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="Separar con comas" />;
  const type = t === 'datetime' ? 'datetime-local' : t;
  return <input className="input" type={type} step={f.step} value={value ?? ''} required={f.required} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} autoComplete={t === 'password' ? 'new-password' : undefined} />;
}

export function FormModal({ title, fields, initial, onSubmit, onClose, submitLabel = 'Guardar', wide }: {
  title: string; fields: FieldDef[]; initial?: any; onSubmit: (data: any) => Promise<any>; onClose: () => void; submitLabel?: string; wide?: boolean;
}) {
  const editing = !!initial?.id;
  const shown = fields.filter((f) => !(editing && f.createOnly));
  const [v, setV] = useState<any>(() => {
    const o: any = {};
    for (const f of shown) {
      let val = initial?.[f.name] ?? (editing ? undefined : f.default);
      if (f.type === 'datetime' && val) val = toLocalInput(val);
      if (f.type === 'select' && f.optionsFrom && initial?.[f.name] === undefined) val = f.default;
      o[f.name] = val ?? (f.type === 'checkbox' ? false : '');
    }
    return o;
  });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const out: any = {};
      for (const f of shown) {
        let val = v[f.name];
        if (f.type === 'number') val = val === '' ? null : Number(val);
        else if (f.type === 'datetime') val = val ? new Date(val).toISOString() : null;
        else if (f.type === 'tags') val = Array.isArray(val) ? val : String(val || '').split(',').map((s: string) => s.trim()).filter(Boolean);
        else if (val === '' && (f.type === 'date' || f.type === 'select' || f.type === undefined || f.type === 'text' || f.type === 'textarea' || f.type === 'email')) val = editing ? null : undefined;
        if (f.type === 'password' && !val) continue;
        out[f.name] = val;
      }
      await onSubmit(out); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={title} onClose={onClose} wide={wide}>
      <form onSubmit={submit}>
        <div className="form">
          {shown.map((f) => (
            <div key={f.name} className={f.full || f.type === 'textarea' ? 'full' : ''}>
              <label className={'f' + (f.required ? ' req' : '')}>{f.label}</label>
              <FieldInput f={f} value={v[f.name]} onChange={(x) => setV((p: any) => ({ ...p, [f.name]: x }))} />
              {f.help && <div className="small muted">{f.help}</div>}
            </div>
          ))}
        </div>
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
  fixed?: Record<string, any>;                 // valores fijos al crear (p. ej. patientId)
  searchable?: boolean; filters?: { name: string; label: string; options: { value: string; label: string }[] }[];
  addLabel?: string; noun?: string; hideAdd?: boolean; allowEdit?: boolean; allowDelete?: boolean;
  rowActions?: (row: any, reload: () => void) => React.ReactNode;
  rowHref?: (row: any) => string;
  extraHeader?: React.ReactNode; onChange?: () => void; refreshKey?: any; emptyText?: string; wide?: boolean;
  beforeSubmit?: (data: any, mode: 'create' | 'update') => any;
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
    if (edit?.id) await api(`/${p.endpoint}/${edit.id}`, { method: 'PATCH', body });
    else await api(`/${p.endpoint}`, { method: 'POST', body: { ...body, ...p.fixed } });
    reload();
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
            <select key={f.name} className="input" style={{ width: 'auto' }} value={flt[f.name] ?? ''} onChange={(e) => setFlt((x) => ({ ...x, [f.name]: e.target.value }))}>
              <option value="">{f.label}: todos</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ))}
          {p.extraHeader}
        </div>
        {canCreate && <button className="btn primary" onClick={() => setEdit(null)}>+ {p.addLabel || 'Nuevo'}</button>}
      </div>
      <Err msg={err} />
      <div className="table-wrap">
        <table className="t">
          <thead><tr>{p.columns.map((c) => <th key={c.key} className={c.right ? 'right' : ''}>{c.label}</th>)}<th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={p.rowHref ? 'click' : ''} onClick={() => p.rowHref && router.push(p.rowHref(r))}>
                {p.columns.map((c) => <td key={c.key} className={c.right ? 'right' : ''}>{c.render ? c.render(r) : (r[c.key] ?? '—')}</td>)}
                <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                  {p.rowActions?.(r, reload)}
                  {canEdit && <button className="btn link" onClick={() => setEdit(r)}>Editar</button>}
                  {canDel && <button className="btn link" style={{ color: 'var(--bad)' }} onClick={() => remove(r)}>Eliminar</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !rows.length && <Empty>{p.emptyText || 'Sin registros'}</Empty>}
        {loading && !rows.length && <Empty>Cargando…</Empty>}
      </div>
      {total > rows.length && <div className="small muted">Mostrando {rows.length} de {total}. Use la búsqueda para acotar.</div>}
      {edit !== undefined && (
        <FormModal title={edit ? `Editar ${p.noun || 'registro'}` : `Nuevo ${p.noun || 'registro'}`} fields={p.fields ?? []} initial={edit ?? undefined} onSubmit={save} onClose={() => setEdit(undefined)} wide={p.wide} />
      )}
    </div>
  );
}
