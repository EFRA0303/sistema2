'use client';
import { StatusMenu, ACTIVE_OPTS } from '@/components/StatusMenu';
import { TreatmentsCatalog } from '@/components/TreatmentsCatalog';
import { Promotions } from '@/components/Promotions';
import Link from 'next/link';
import { PackageItems, PackageTotals, pkgTotals, type PkgItem } from '@/components/PackageItems';
import { Icon } from '@/components/Icon';
import { useEffect, useState } from 'react';
import { api, upload } from '@/lib/api';
import { avatarUrl } from '@/components/Avatar';
import { useAuth } from '@/lib/auth';
import { CrudTable } from '@/components/CrudTable';
import { Err, Modal, Pill } from '@/components/ui';
import { fmtDate, money } from '@/lib/format';
import { currencySymbol } from '@/lib/currency';
import { Select } from '@/components/Select';

/** Estado como botón: un clic alterna Activo / Inactivo (solo quien puede editar el catálogo). */
function ActiveToggle({ endpoint, row }: { endpoint: string; row: any }) {
  const { can } = useAuth();
  return <StatusMenu endpoint={endpoint} row={row} field="active" options={ACTIVE_OPTS()} canEdit={can('catalog', 'edit')} />;
}
const activeOf = (endpoint: string) => (r: any) => <ActiveToggle endpoint={endpoint} row={r} />;

function PackageForm({ initial, treatments, onClose, onDone }: { initial?: any; treatments: any[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<any>({ name: initial?.name ?? '', description: initial?.description ?? '', price: initial?.price ?? '', validityDays: initial?.validityDays ?? 90, active: initial?.active ?? true });
  const [items, setItems] = useState<PkgItem[]>(initial?.items?.length ? initial.items : [{ treatmentId: '', sessions: 1 }]);
  const [photo, setPhoto] = useState<{ file?: File; remove?: boolean }>({}); const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!photo.file) { setPreview(null); return; } const u = URL.createObjectURL(photo.file); setPreview(u); return () => URL.revokeObjectURL(u); }, [photo.file]);
  const cover = preview ?? (!photo.remove && initial?.id ? avatarUrl('packages', initial.id, initial.photoAt) : null);
  const t = pkgTotals(items, treatments, f.price);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const list = items.filter((i) => i.treatmentId);
    if (!list.length) return setErr('Agregue al menos un tratamiento al paquete.');
    setBusy(true);
    try {
      const body = { ...f, price: f.price === '' ? t.sum : Number(f.price), validityDays: Number(f.validityDays) || 90, items: list };
      const saved: any = initial ? await api(`/packages/${initial.id}`, { method: 'PATCH', body }) : await api('/packages', { method: 'POST', body });
      const id = initial?.id ?? saved?.id;
      if (id && photo.file) { const fd = new FormData(); fd.append('file', photo.file); await upload(`/avatars/packages/${id}`, fd); }
      else if (id && photo.remove && initial?.photoAt) await api(`/avatars/packages/${id}`, { method: 'DELETE' });
      onDone(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={initial ? `Editar paquete${initial.custom ? ' personalizado' : ''}` : 'Nuevo paquete'} onClose={onClose} wide>
      <form onSubmit={go} className="stack">
        <div className="form">
          <div><label className="f req">Nombre</label><input className="input" required placeholder="Ej. Reductor abdominal" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="f">Vigencia (días)</label><input className="input" type="number" min="1" value={f.validityDays} onChange={(e) => setF({ ...f, validityDays: e.target.value })} /></div>
          <div><label className="f">Descripción</label><textarea className="input" style={{ minHeight: 96 }} placeholder="Ej. Plan integral de reducción de abdomen." value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
          <div><label className="f">Imagen del paquete</label>
            <div className="pkg-photo">
              <div className="pkg-cover sm">{cover ? <img src={cover} alt="" /> : <Icon name="layers" size={30} />}</div>
              <div className="stack" style={{ gap: 6 }}>
                <label className="btn sm">{cover ? 'Cambiar imagen' : 'Subir imagen'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) setPhoto({ file }); e.target.value = ''; }} /></label>
                {cover && <button type="button" className="btn sm danger" onClick={() => setPhoto({ remove: true })}><Icon name="trash" size={15} /> Quitar</button>}
                <small className="muted">JPG, PNG o WEBP. Se recorta en formato horizontal.</small>
              </div>
            </div></div>
        </div>
        <div><label className="f">¿Qué incluye el paquete?</label><PackageItems items={items} setItems={setItems as any} treatments={treatments} /></div>
        <div className="form">
          <div><label className="f req">Precio del paquete ({currencySymbol()})</label>
            <div className="row"><input className="input" type="number" min="0" step="0.01" required placeholder={t.sum ? String(t.sum) : 'Ej. 1200'} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
              {t.sum > 0 && Number(f.price) !== t.sum && <button type="button" className="btn sm nowrap" onClick={() => setF({ ...f, price: t.sum })}>Usar suma</button>}</div>
            <div className="small muted" style={{ marginTop: 4 }}>Es lo que paga el paciente por todo el paquete. Si es menor que la suma, la diferencia es el ahorro.</div></div>
          <PackageTotals items={items} treatments={treatments} price={f.price} />
        </div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Guardar</button></div>
      </form>
    </Modal>
  );
}

/** Detalle completo de un paquete: tratamientos, sesiones, precio unitario, subtotales y totales. */
function PackageDetail({ r, treatments, sold, onClose, onEdit }: { r: any; treatments: any[]; sold: number; onClose: () => void; onEdit?: () => void }) {
  const t = pkgTotals(r.items, treatments, r.price); const T = (id: string) => treatments.find((x) => x.id === id);
  const cover = avatarUrl('packages', r.id, r.photoAt);
  return (
    <Modal title={r.custom ? r.name.split(' · ')[0] : r.name} onClose={onClose} wide>
      <div className="stack">
        {cover && <div className="pkg-cover"><img src={cover} alt="" /></div>}
        <div className="row wrap"><span className="pill mute">{r.code ?? '—'}</span><span className={'pill ' + (r.custom ? 'warn' : 'info')}>{r.custom ? 'Personalizado' : 'Predefinido'}</span><Pill value={r.active ? 'ok' : 'mute'} label={r.active ? 'Activo' : 'Inactivo'} />{sold > 0 && <span className="pill mute">Vendido {sold} {sold === 1 ? 'vez' : 'veces'}</span>}</div>
        {r.custom && r.patient && <div>Paciente: <Link href={`/patients/${r.patient.id}`}>{r.patient.firstName} {r.patient.lastName}</Link></div>}
        {r.description && <div className="muted">{r.description}</div>}
        <table className="pkg-items"><thead><tr><th>Incluye</th><th className="n">Sesiones</th><th className="r">Precio unit.</th><th className="r">Subtotal</th></tr></thead>
          <tbody>{r.items.map((i: any) => { const x = T(i.treatmentId); const u = Number(x?.price) || 0; return (
            <tr key={i.treatmentId}><td><b>{x?.name ?? '?'}</b>{x?.durationMinutes ? <div className="small muted">{x.durationMinutes} min por sesión</div> : null}</td><td className="n">× {i.sessions}</td><td className="r">{money(u)}</td><td className="r">{money(u * i.sessions)}</td></tr>); })}
            <tr><td><span className="muted">Total a precio suelto</span></td><td className="n"><b>{t.sessions}</b></td><td /><td className="r"><b>{money(t.sum)}</b></td></tr></tbody></table>
        <div className="pkg-foot">
          <div className="main"><span>Precio del paquete</span><b>{money(r.price)}</b>{t.saving > 0.004 && <small>Ahorra {money(t.saving)} ({t.off} %)</small>}</div>
          <div><span>Por sesión</span><b>{t.sessions ? money(t.perSession) : '—'}</b></div>
          <div><span>Vigencia</span><b>{r.validityDays} días</b></div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>{onEdit && <button className="btn" onClick={onEdit}><Icon name="pencil" size={15} /> Editar</button>}<button className="btn primary" onClick={onClose}>Cerrar</button></div>
      </div>
    </Modal>
  );
}

function Packages() {
  const { can } = useAuth();
  const [rows, setRows] = useState<any[]>([]); const [tr, setTr] = useState<any[]>([]); const [sold, setSold] = useState<Record<string, number>>({});
  const [edit, setEdit] = useState<any>(); const [detail, setDetail] = useState<any>();
  const [type, setType] = useState<'pre' | 'custom'>('pre'); const [q, setQ] = useState(''); const [st, setSt] = useState(''); const [sort, setSort] = useState('name');
  const [view, setViewRaw] = useState<'grid' | 'list'>('grid');
  useEffect(() => { try { const v = localStorage.getItem('pkg-view'); if (v === 'list' || v === 'grid') setViewRaw(v); } catch { /* sin almacenamiento */ } }, []);
  const setView = (v: 'grid' | 'list') => { setViewRaw(v); try { localStorage.setItem('pkg-view', v); } catch { /* sin almacenamiento */ } };
  const load = () => { api('/packages', { query: { limit: 1000, custom: false } }).then((r) => setRows(r.data)); api('/packages/stats/sold').then(setSold).catch(() => {}); };
  useEffect(() => { load(); api('/treatments', { query: { limit: 500 } }).then((r) => setTr(r.data)); }, []);
  const T = (id: string) => tr.find((t) => t.id === id);
  const norm = (x: string) => (x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const title = (r: any) => (r.custom ? r.name.split(' · ')[0] : r.name);
  const ofType = rows.filter((r) => !!r.custom === (type === 'custom')); const nCustom = rows.filter((r) => r.custom).length;
  const tot = (r: any) => pkgTotals(r.items, tr, r.price);
  // indicadores (sobre los paquetes activos del tipo elegido)
  const act = ofType.filter((r) => r.active);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
  const popular = [...ofType].filter((r) => (sold[r.id] ?? 0) > 0).sort((a, b) => (sold[b.id] ?? 0) - (sold[a.id] ?? 0))[0];
  const shown = ofType.filter((r) => (st === '' ? true : st === 'on' ? r.active : !r.active)).filter((r) => {
    const k = norm(q.trim()); if (!k) return true;
    return norm(`${r.code} ${r.name} ${r.description ?? ''} ${r.patient ? `${r.patient.firstName} ${r.patient.lastName} ${r.patient.code}` : ''} ${r.items.map((i: any) => T(i.treatmentId)?.name).join(' ')}`).includes(k);
  }).sort((a, b) => sort === 'priceUp' ? a.price - b.price : sort === 'priceDown' ? b.price - a.price : sort === 'saving' ? tot(b).saving - tot(a).saving : sort === 'sold' ? (sold[b.id] ?? 0) - (sold[a.id] ?? 0) : title(a).localeCompare(title(b), 'es'));
  const canEdit = can('catalog', 'edit');
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row between wrap">
        <div><div className="row" style={{ gap: 10, alignItems: 'center' }}><h2 style={{ margin: 0 }}>Paquetes</h2><span className="count-badge">{ofType.length}</span></div><p className="muted" style={{ margin: '2px 0 0' }}>Catálogo de paquetes predefinidos del spa.</p></div>
        {can('catalog', 'create') && <button className="btn primary" onClick={() => setEdit({})}>+ Nuevo paquete</button>}
      </div>
      <div className="pkg-bar">
        <input className="input grow" placeholder="Buscar paquetes…" aria-label="Buscar paquetes" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="input" aria-label="Estado" value={st} onChange={(e) => setSt(e.target.value)}><option value="">Todos los estados</option><option value="on">Activos</option><option value="off">Inactivos</option></Select>
        <Select className="input" aria-label="Ordenar" value={sort} onChange={(e) => setSort(e.target.value)}><option value="name">Ordenar por: Nombre</option><option value="priceUp">Ordenar por: Menor precio</option><option value="priceDown">Ordenar por: Mayor precio</option><option value="saving">Ordenar por: Mayor ahorro</option><option value="sold">Ordenar por: Más vendidos</option></Select>
        <div className="seg ico"><button className={view === 'grid' ? 'on' : ''} title="Ver en tarjetas" aria-label="Ver en tarjetas" onClick={() => setView('grid')}><Icon name="grid" size={17} /></button><button className={view === 'list' ? 'on' : ''} title="Ver en lista" aria-label="Ver en lista" onClick={() => setView('list')}><Icon name="list" size={17} /></button></div>
      </div>
      {!shown.length ? <div className="card muted">{ofType.length ? 'Ningún paquete coincide con la búsqueda.' : type === 'pre' ? 'No hay paquetes predefinidos.' : 'Aún no hay paquetes personalizados.'}</div>
        : view === 'grid' ? (
          <div className="pkg-grid">{shown.map((r) => {
            const t = tot(r); const cover = avatarUrl('packages', r.id, r.photoAt);
            return (
              <article key={r.id} className={'pkg-card' + (r.active ? '' : ' off')}>
                <div className="pkg-cover">{cover ? <img src={cover} alt="" loading="lazy" /> : <Icon name="layers" size={44} />}
                  <span className="pkg-code">{r.code ?? '—'}{r.custom ? ' · Personalizado' : ''}</span>
                  <span className="pkg-st"><ActiveToggle endpoint="packages" row={r} /></span></div>
                <div className="pkg-body">
                  <h3>{title(r)}</h3>
                  <div className="small muted pkg-desc">{r.custom && r.patient ? <>Paciente: <Link href={`/patients/${r.patient.id}`}>{r.patient.firstName} {r.patient.lastName}</Link></> : r.description}</div>
                  <div className="pkg-price"><b>{money(r.price)}</b>{t.saving > 0.004 && <span>Ahorro: {money(t.saving)}</span>}</div>
                  <div className="pkg-inc"><div><Icon name="layers" size={15} /> Incluye:</div>
                    <ul>{r.items.map((i: any) => <li key={i.treatmentId}><b>{i.sessions}</b> {i.sessions === 1 ? 'sesión' : 'sesiones'} de {T(i.treatmentId)?.name ?? '?'}</li>)}</ul></div>
                  <div className="pkg-meta"><span><Icon name="clock" size={15} /> {t.sessions} sesiones en total</span><span><Icon name="calendar" size={15} /> Vigencia: {r.validityDays} días</span></div>
                  <div className="pkg-btns"><button className="btn primary" onClick={() => setDetail(r)}><Icon name="eye" size={16} /> Ver detalles</button>{canEdit && <button className="btn" onClick={() => setEdit(r)}><Icon name="pencil" size={16} /> Editar</button>}</div>
                </div>
              </article>
            );
          })}</div>
        ) : (
          <div className="table-wrap"><table className="t"><thead><tr><th>Código</th><th>Paquete</th><th>Incluye</th><th className="right">Sesiones</th><th className="right">Precio</th><th className="right">Ahorro</th><th>Vigencia</th><th>Estado</th><th className="right">Acciones</th></tr></thead>
            <tbody>{shown.map((r) => { const t = tot(r); return (
              <tr key={r.id}><td className="nowrap">{r.code ?? '—'}</td><td><b>{title(r)}</b><div className="small muted">{r.custom && r.patient ? `Paciente: ${r.patient.firstName} ${r.patient.lastName}` : r.description}</div></td>
                <td className="small">{r.items.map((i: any) => <div key={i.treatmentId}>{i.sessions} × {T(i.treatmentId)?.name ?? '?'}</div>)}</td>
                <td className="right">{t.sessions}</td><td className="right"><b>{money(r.price)}</b><div className="small muted">{t.sessions ? `${money(t.perSession)} / sesión` : ''}</div></td>
                <td className="right">{t.saving > 0.004 ? <span style={{ color: 'var(--ok)' }}>{money(t.saving)}<div className="small">{t.off} %</div></span> : '—'}</td>
                <td className="nowrap">{r.validityDays} días</td><td><ActiveToggle endpoint="packages" row={r} /></td>
                <td className="right nowrap"><button className="btn link icon-edit" title="Ver detalles" aria-label="Ver detalles" onClick={() => setDetail(r)}><Icon name="eye" size={16} /></button>{canEdit && <button className="btn link icon-edit" title="Editar" aria-label="Editar" onClick={() => setEdit(r)}><Icon name="pencil" size={16} /></button>}</td></tr>); })}</tbody></table></div>
        )}
      {detail && <PackageDetail r={detail} treatments={tr} sold={sold[detail.id] ?? 0} onClose={() => setDetail(undefined)} onEdit={canEdit ? () => { setEdit(detail); setDetail(undefined); } : undefined} />}
      {edit && <PackageForm initial={edit.id ? edit : undefined} treatments={tr} onClose={() => setEdit(undefined)} onDone={load} />}
    </div>
  );
}

export default function CatalogPage() {
  const [tab, setTab] = useState('treatments');
  const [cats, setCats] = useState<any[]>([]);
  const loadCats = () => api('/categories', { query: { limit: 500 } }).then((r) => setCats(r.data)).catch(() => {});
  useEffect(() => { loadCats(); }, []);
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Tratamientos, paquetes y promociones</h1><p>Catálogo de servicios por categoría, con duración, indicaciones, contraindicaciones y precio por sesión. Las sesiones se manejan en los paquetes</p></div></div>
      <div className="tabs" style={{ alignItems: 'center' }}>
        {([['treatments', 'Tratamientos'], ['packages', 'Paquetes'], ['promotions', 'Promociones']] as [string, string][]).map(([k, l]) => <button key={k} className={k === tab ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
        <span style={{ flex: 1 }} />
        <div role="button" tabIndex={0} className={'btn sm' + (tab === 'categories' ? ' primary' : '')} style={{ marginBottom: 6, whiteSpace: 'nowrap' }} aria-pressed={tab === 'categories'}
          onClick={() => setTab('categories')} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setTab('categories'))}><Icon name="catalog" size={16} /> Categorías</div>
      </div>
      {tab === 'treatments' && <TreatmentsCatalog cats={cats} />}
      {tab === 'categories' && (
        <CrudTable endpoint="categories" module="catalog" noun="categoría" addLabel="Nueva categoría" searchable allowDelete onChange={loadCats}
          fields={[{ name: 'name', label: 'Nombre', required: true, placeholder: 'Ej. Corporal / reductor' }, { name: 'description', label: 'Descripción', type: 'textarea', placeholder: 'Ej. Tratamientos para modelar y reducir medidas.' }, { name: 'active', label: 'Estado', type: 'checkbox', placeholder: 'Activa', default: true }]}
          columns={[{ key: 'code', label: 'Código', render: (r: any) => <span className="nowrap">{r.code ?? '—'}</span> }, { key: 'name', label: 'Categoría', render: (r) => <b>{r.name}</b> }, { key: 'description', label: 'Descripción', render: (r) => <span className="small">{r.description}</span> }, { key: 'active', label: 'Estado', render: activeOf('categories') }]} />
      )}
      {tab === 'packages' && <Packages />}
      {tab === 'promotions' && <Promotions />}
    </div>
  );
}
