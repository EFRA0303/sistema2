'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { avatarUrl } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { StatusMenu, ACTIVE_OPTS } from '@/components/StatusMenu';
import { Select } from '@/components/Select';
import { Err, Modal } from '@/components/ui';
import { ImagePanel } from '@/components/ImagePanel';
import { money } from '@/lib/format';
import { currencySymbol } from '@/lib/currency';

const PAGE = 6;
const norm = (x: string) => (x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const CAMERA = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13.5" r="3.5" /></svg>;
const CHECK = <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const SHIELD = <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.500-7-10V6z" /><path d="M12 8v4M12 15.500v.01" /></svg>;
const SPARK = <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 2l1.800 5.500L19 9l-5.200 1.500L12 16l-1.800-5.500L5 9l5.200-1.500zM18.500 14l.9 2.600 2.600.9-2.600.9-.9 2.600-.9-2.600-2.600-.9 2.600-.9z" /></svg>;
const DOTS = <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>;

/** Editor de beneficios: se escribe uno y se agrega con Enter o con el botón; se quitan con la «×». */
function BenefitsEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState('');
  const add = () => {
    const parts = t.split('\n').map((x) => x.trim()).filter(Boolean); if (!parts.length) return;
    const out = [...value]; for (const p of parts) if (!out.some((o) => o.toLowerCase() === p.toLowerCase())) out.push(p);
    onChange(out.slice(0, 12)); setT('');
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8 }}>
        <input className="input grow" maxLength={90} placeholder="Ej. Mejora la circulación (Enter para agregar)" value={t} onChange={(e) => setT(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} onPaste={(e) => { const x = e.clipboardData.getData('text'); if (x.includes('\n')) { e.preventDefault(); setT(x); setTimeout(add, 0); } }} />
        <button type="button" className="btn" onClick={add} disabled={!t.trim() || value.length >= 12}>+ Agregar</button>
      </div>
      {value.length > 0 && <ul className="tr-ben-edit">{value.map((b, i) => (
        <li key={b}><span className="tr-ck">{CHECK}</span><span>{b}</span><button type="button" aria-label={`Quitar ${b}`} onClick={() => onChange(value.filter((_, k) => k !== i))}>×</button></li>))}</ul>}
      <small className="muted">{value.length}/12 beneficios. Aparecen en la tarjeta del tratamiento.</small>
    </div>
  );
}

function TreatmentForm({ initial, cats, onClose, onDone }: { initial?: any; cats: any[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<any>({ name: initial?.name ?? '', categoryId: initial?.categoryId ?? '', durationMinutes: initial?.durationMinutes ?? 45, price: initial?.price ?? '', description: initial?.description ?? '', indications: initial?.indications ?? '', contraindications: initial?.contraindications ?? '' });
  const [benefits, setBenefits] = useState<string[]>(initial?.benefits ?? []);
  // Productos que se suelen usar (la fisioterapeuta los marca al registrar la sesión)
  const [prodList, setProdList] = useState<any[]>([]); const [sp, setSp] = useState<string[]>((initial?.suggestedProducts ?? []).map((x: any) => x.productId));
  useEffect(() => { api('/products', { query: { active: true, sessionUse: true, limit: 500 } }).then((r) => setProdList(r.data)).catch(() => api('/sessions/meta/products').then((r) => setProdList(r.data.filter((x: any) => x.sessionUse !== false))).catch(() => {})); }, []);
  const [photo, setPhoto] = useState<{ file?: File; remove?: boolean }>({}); const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [panel, setPanel] = useState(false);
  useEffect(() => { if (!photo.file) { setPreview(null); return; } const u = URL.createObjectURL(photo.file); setPreview(u); return () => URL.revokeObjectURL(u); }, [photo.file]);
  const cover = preview ?? (!photo.remove && initial?.id ? avatarUrl('treatments', initial.id, initial.photoAt) : null);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const body = { ...f, categoryId: f.categoryId || null, durationMinutes: Number(f.durationMinutes), price: Number(f.price), benefits, suggestedProducts: sp.map((id) => ({ productId: id, quantity: 1 })) };
      const saved: any = initial ? await api(`/treatments/${initial.id}`, { method: 'PATCH', body }) : await api('/treatments', { method: 'POST', body });
      const id = initial?.id ?? saved?.id;
      if (id && photo.file) { const fd = new FormData(); fd.append('file', photo.file); await upload(`/avatars/treatments/${id}`, fd); }
      else if (id && photo.remove && initial?.photoAt) await api(`/avatars/treatments/${id}`, { method: 'DELETE' });
      onDone(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={initial ? 'Editar tratamiento' : 'Nuevo tratamiento'} onClose={onClose} wide>
      <form onSubmit={go} className="stack">
        <div className="form">
          <div><label className="f req">Nombre</label><input className="input" required placeholder="Ej. Carboxiterapia" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="f">Categoría</label>
            <Select className="input" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">— Sin categoría —</option>{cats.filter((c) => c.active || c.id === f.categoryId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            <small className="muted">Las categorías se crean en la pestaña «Categorías».</small></div>
          <div><label className="f req">Duración por sesión (min)</label><input className="input" type="number" min="5" step="5" required placeholder="Ej. 45" value={f.durationMinutes} onChange={(e) => setF({ ...f, durationMinutes: e.target.value })} /></div>
          <div><label className="f req">Precio ({currencySymbol()})</label><input className="input" type="number" min="0" step="0.01" required placeholder="Ej. 150" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
            <small className="muted">Precio de una sesión. Los precios por cantidad se arman en los paquetes.</small></div>
        </div>
        <div><label className="f">Imagen del tratamiento</label>
          <div className="pkg-photo">
            <div className="pkg-cover sm">{cover ? <img src={cover} alt="" /> : <Icon name="treatments" size={30} />}</div>
            <div className="stack" style={{ gap: 6 }}>
              <button type="button" className="btn sm" onClick={() => setPanel(true)}>{cover ? 'Cambiar imagen' : 'Agregar imagen'}</button>
              {cover && <button type="button" className="btn sm danger" onClick={() => setPhoto({ remove: true })}><Icon name="trash" size={15} /> Quitar</button>}
              <small className="muted">Desde tu equipo o con un enlace. Formato horizontal.</small>
            </div>
          </div></div>
        <div><label className="f">Beneficios</label><BenefitsEditor value={benefits} onChange={setBenefits} /></div>
        <div className="tp-box">
          <div className="row between"><b>Productos que se podrían usar en este tratamiento</b></div>
          <div className="small muted">Solo una lista de posibles. La fisioterapeuta indicará cuáles usó en cada sesión.</div>
          {sp.length > 0 && <div className="row wrap" style={{ gap: 8 }}>{sp.map((id) => { const pr = prodList.find((y) => y.id === id); return (
            <span key={id} className="tp-chip">{pr?.name ?? 'Producto'}<button type="button" aria-label={`Quitar ${pr?.name ?? 'producto'}`} onClick={() => setSp((l) => l.filter((x) => x !== id))}>×</button></span>); })}</div>}
          <Select className="input" aria-label="Agregar producto" value="" onChange={(e) => { if (e.target.value) setSp((l) => [...l, e.target.value]); }}>
            <option value="">+ Agregar producto…</option>{prodList.filter((y) => !sp.includes(y.id)).map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
          </Select>
        </div>
        <div><label className="f">Descripción</label><textarea className="input" placeholder="Ej. Infiltración de CO₂ que mejora la circulación y reduce la grasa localizada." value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
        <div className="form">
          <div><label className="f">Indicaciones</label><textarea className="input" placeholder="Ej. Celulitis, flacidez, grasa localizada, várices leves." value={f.indications ?? ''} onChange={(e) => setF({ ...f, indications: e.target.value })} /></div>
          <div><label className="f">Contraindicaciones</label><textarea className="input" placeholder="Ej. Embarazo, hipertensión no controlada, anticoagulantes." value={f.contraindications ?? ''} onChange={(e) => setF({ ...f, contraindications: e.target.value })} /></div>
        </div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>Guardar</button></div>
      </form>
      {panel && <ImagePanel onClose={() => setPanel(false)} onUse={(file) => setPhoto({ file })} />}
    </Modal>
  );
}

function TreatmentDetail({ r, packages, onClose, onEdit }: { r: any; packages: any[]; onClose: () => void; onEdit?: () => void }) {
  const cover = avatarUrl('treatments', r.id, r.photoAt);
  const inPk = packages.filter((p) => p.active && !p.custom && p.items?.some((i: any) => i.treatmentId === r.id));
  return (
    <Modal title={r.name} onClose={onClose} wide>
      <div className="stack">
        <div className="pkg-cover">{cover ? <img src={cover} alt="" /> : <Icon name="treatments" size={44} />}<span className="pkg-code">{r.code ?? '—'}</span></div>
        <div className="row between wrap"><div><b>{r.category?.name ?? 'Tratamiento individual'}</b><div className="small muted">{r.durationMinutes} min por sesión</div></div><div className="tr-price"><b>{money(r.price)}</b><span> / sesión</span></div></div>
        {r.description && <p style={{ margin: 0 }}>{r.description}</p>}
        {r.benefits?.length > 0 && <div><div className="tr-h">{SPARK} Beneficios</div><ul className="tr-ben">{r.benefits.map((b: string) => <li key={b}><span className="tr-ck">{CHECK}</span>{b}</li>)}</ul></div>}
        {r.indications && <div><div className="tr-h">Indicaciones</div><p className="small" style={{ margin: 0 }}>{r.indications}</p></div>}
        <div><div className="tr-h warn">{SHIELD} Contraindicaciones</div><p className="small" style={{ margin: 0 }}>{r.contraindications || 'No se registraron contraindicaciones.'}</p></div>
        {inPk.length > 0 && <div><div className="tr-h">Incluido en paquetes</div><div className="row wrap" style={{ gap: 6 }}>{inPk.map((p) => <span key={p.id} className="pill info">{p.code} · {p.name}</span>)}</div></div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>{onEdit && <button className="btn" onClick={onEdit}><Icon name="pencil" size={16} /> Editar</button>}<button className="btn primary" onClick={onClose}>Cerrar</button></div>
      </div>
    </Modal>
  );
}

export function TreatmentsCatalog({ cats }: { cats: any[] }) {
  const { can } = useAuth();
  const [rows, setRows] = useState<any[]>([]); const [pks, setPks] = useState<any[]>([]); const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(''); const [cat, setCat] = useState(''); const [st, setSt] = useState(''); const [sort, setSort] = useState('name'); const [page, setPage] = useState(1);
  const [view, setViewRaw] = useState<'grid' | 'list'>('grid');
  const [edit, setEdit] = useState<any>(); const [detail, setDetail] = useState<any>(); const [menu, setMenu] = useState<string | null>(null); const [open, setOpen] = useState<Record<string, boolean>>({}); const [err, setErr] = useState('');
  const [imgFor, setImgFor] = useState<any>();
  useEffect(() => { try { const v = localStorage.getItem('tr-view'); if (v === 'list' || v === 'grid') setViewRaw(v); } catch { /* sin almacenamiento */ } }, []);
  const setView = (v: 'grid' | 'list') => { setViewRaw(v); try { localStorage.setItem('tr-view', v); } catch { /* sin almacenamiento */ } };
  const load = () => { setLoading(true); api('/treatments', { query: { limit: 1000 } }).then((r) => setRows(r.data)).catch((e) => setErr(e.message)).finally(() => setLoading(false)); };
  useEffect(() => { load(); api('/packages', { query: { limit: 1000 } }).then((r) => setPks(r.data)).catch(() => {}); }, []);
  useEffect(() => { const h = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.tr-menu')) setMenu(null); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  const canEdit = can('catalog', 'edit');
  const shown = useMemo(() => rows.filter((r) => (!cat || r.categoryId === cat) && (st === '' || (st === 'on') === !!r.active) &&
    (!norm(q.trim()) || norm(`${r.code} ${r.name} ${r.category?.name ?? ''} ${r.description ?? ''} ${(r.benefits ?? []).join(' ')}`).includes(norm(q.trim()))))
    .sort((a, b) => sort === 'priceUp' ? a.price - b.price : sort === 'priceDown' ? b.price - a.price : sort === 'duration' ? a.durationMinutes - b.durationMinutes : sort === 'code' ? String(a.code).localeCompare(String(b.code)) : a.name.localeCompare(b.name, 'es')), [rows, q, cat, st, sort]);
  useEffect(() => setPage(1), [q, cat, st, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)); const cur = Math.min(page, pages); const view6 = shown.slice((cur - 1) * PAGE, cur * PAGE);

  async function saveImage(file: File) { const fd = new FormData(); fd.append('file', file); await upload(`/avatars/treatments/${imgFor.id}`, fd); load(); }
  async function remove(r: any) {
    setMenu(null);
    if (!confirm(`¿Eliminar el tratamiento «${r.name}»? Esta acción no se puede deshacer.`)) return;
    try { await api(`/treatments/${r.id}`, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); }
  }
  const sub = (r: any) => r.category?.name ?? 'Tratamiento individual';

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row between wrap">
        <div><div className="row" style={{ gap: 10, alignItems: 'center' }}><h2 style={{ margin: 0 }}>Tratamientos</h2><span className="count-badge">{rows.length}</span></div><p className="muted" style={{ margin: '2px 0 0' }}>Catálogo de servicios por sesión.</p></div>
        {can('catalog', 'create') && <button className="btn primary" onClick={() => setEdit({})}>+ Nuevo tratamiento</button>}
      </div>
      <div className="pkg-bar">
        <div className="tr-search grow"><Icon name="search" size={16} /><input className="input" placeholder="Buscar tratamiento…" aria-label="Buscar tratamiento" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select className="input" aria-label="Categoría" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Categoría: Todas</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select className="input" aria-label="Estado" value={st} onChange={(e) => setSt(e.target.value)}><option value="">Estado: Todos</option><option value="on">Activos</option><option value="off">Inactivos</option></Select>
        <Select className="input" aria-label="Ordenar" value={sort} onChange={(e) => setSort(e.target.value)}><option value="name">Ordenar por nombre</option><option value="code">Ordenar por código</option><option value="priceUp">Menor precio</option><option value="priceDown">Mayor precio</option><option value="duration">Menor duración</option></Select>
        <div className="seg ico"><button className={view === 'grid' ? 'on' : ''} title="Ver en tarjetas" aria-label="Ver en tarjetas" onClick={() => setView('grid')}><Icon name="grid" size={17} /></button><button className={view === 'list' ? 'on' : ''} title="Ver en lista" aria-label="Ver en lista" onClick={() => setView('list')}><Icon name="list" size={17} /></button></div>
      </div>
      <Err msg={err} />
      {!view6.length ? <div className="card muted">{loading ? 'Cargando…' : rows.length ? 'Ningún tratamiento coincide con los filtros.' : 'Aún no hay tratamientos.'}</div>
        : view === 'grid' ? (
          <div className="pkg-grid tr-grid">{view6.map((r) => {
            const cover = avatarUrl('treatments', r.id, r.photoAt); const ben: string[] = r.benefits ?? [];
            return (
              <article key={r.id} className={'pkg-card tr-card' + (r.active ? '' : ' off')}>
                <div className="pkg-cover">{cover ? <img src={cover} alt="" loading="lazy" /> : <Icon name="treatments" size={44} />}
                  <span className="pkg-code">{r.code ?? '—'}</span>
                  <span className="pkg-st"><StatusMenu endpoint="treatments" row={r} field="active" options={ACTIVE_OPTS()} canEdit={canEdit} /></span>
                  {canEdit && <button type="button" className="tr-cam" data-tip={r.photoAt ? 'Cambiar imagen' : 'Subir imagen'} aria-label="Cambiar imagen" onClick={() => setImgFor(r)}>{CAMERA}</button>}</div>
                <div className="pkg-body">
                  <div><h3>{r.name}</h3><div className="small muted">{sub(r)}</div></div>
                  <div className="tr-bens">
                    {ben.length > 0 ? <><div className="tr-h">{SPARK} Beneficios</div><ul className="tr-ben">{ben.slice(0, 2).map((b) => <li key={b}><span className="tr-ck">{CHECK}</span>{b}</li>)}</ul>
                      {ben.length > 2 && <button type="button" className="tr-more" onClick={() => setDetail(r)}>+{ben.length - 2} más</button>}</>
                      : <div className="small muted tr-nobens">{canEdit ? 'Aún sin beneficios. Edita el tratamiento para agregarlos.' : 'Sin beneficios registrados.'}</div>}
                  </div>
                  <div className="tr-dp"><span><Icon name="clock" size={16} /> <b>{r.durationMinutes} min</b></span><span className="tr-price"><b>{money(r.price)}</b><small> / sesión</small></span></div>
                  <button type="button" className="tr-contra" aria-expanded={!!open[r.id]} onClick={() => setOpen({ ...open, [r.id]: !open[r.id] })}><span>{SHIELD} {open[r.id] ? 'Ocultar contraindicaciones' : 'Ver contraindicaciones'}</span><i>{open[r.id] ? '⌃' : '›'}</i></button>
                  {open[r.id] && <div className="small tr-contra-txt">{r.contraindications || 'No se registraron contraindicaciones.'}</div>}
                  <div className="tr-btns">
                    <button className="btn grow" onClick={() => setDetail(r)}><Icon name="eye" size={16} /> Ver detalle</button>
                    {canEdit && <button className="btn icon" title="Editar" aria-label="Editar" onClick={() => setEdit(r)}><Icon name="pencil" size={16} /></button>}
                    {can('catalog', 'delete') && <div className="tr-menu"><button className="btn icon" aria-label="Más acciones" onClick={() => setMenu(menu === r.id ? null : r.id)}>{DOTS}</button>
                      {menu === r.id && <div className="al-dd"><button onClick={() => { setMenu(null); setDetail(r); }}>Ver detalle</button>{canEdit && <button onClick={() => { setMenu(null); setEdit(r); }}>Editar</button>}<button className="bad" onClick={() => remove(r)}>Eliminar</button></div>}</div>}
                  </div>
                </div>
              </article>
            );
          })}</div>
        ) : (
          <div className="table-wrap"><table className="t"><thead><tr><th>Código</th><th>Tratamiento</th><th>Beneficios</th><th className="right">Duración</th><th className="right">Precio</th><th>Estado</th><th className="right">Acciones</th></tr></thead>
            <tbody>{view6.map((r) => (
              <tr key={r.id}><td className="nowrap">{r.code ?? '—'}</td><td><b>{r.name}</b><div className="small muted">{sub(r)}</div></td>
                <td className="small">{(r.benefits ?? []).slice(0, 3).map((b: string) => <div key={b}>✓ {b}</div>)}{(r.benefits ?? []).length > 3 && <span className="muted">+{r.benefits.length - 3} más</span>}</td>
                <td className="right nowrap">{r.durationMinutes} min</td><td className="right"><b>{money(r.price)}</b></td>
                <td><StatusMenu endpoint="treatments" row={r} field="active" options={ACTIVE_OPTS()} canEdit={canEdit} /></td>
                <td className="right nowrap"><button className="btn link icon-edit" title="Ver detalle" aria-label="Ver detalle" onClick={() => setDetail(r)}><Icon name="eye" size={16} /></button>
                  {canEdit && <button className="btn link icon-edit" title="Editar" aria-label="Editar" onClick={() => setEdit(r)}><Icon name="pencil" size={16} /></button>}
                  {can('catalog', 'delete') && <button className="btn link icon-edit" title="Eliminar" aria-label="Eliminar" onClick={() => remove(r)}><Icon name="trash" size={16} /></button>}</td></tr>))}</tbody></table></div>
        )}
      <div className="row between wrap tr-foot">
        <span className="muted">Mostrando {view6.length} de {shown.length} {shown.length === 1 ? 'tratamiento' : 'tratamientos'}</span>
        {pages > 1 && <div className="row" style={{ gap: 6 }}>{Array.from({ length: pages }, (_, i) => i + 1).map((n) => <button key={n} className={'btn sm' + (n === cur ? ' primary' : '')} onClick={() => setPage(n)}>{n}</button>)}
          <button className="btn sm" disabled={cur >= pages} aria-label="Siguiente" onClick={() => setPage(cur + 1)}>›</button></div>}
      </div>
      {imgFor && <ImagePanel title={`Imagen · ${imgFor.name}`} onClose={() => setImgFor(undefined)} onUse={saveImage} />}
      {detail && <TreatmentDetail r={detail} packages={pks} onClose={() => setDetail(undefined)} onEdit={canEdit ? () => { setEdit(detail); setDetail(undefined); } : undefined} />}
      {edit && <TreatmentForm initial={edit.id ? edit : undefined} cats={cats} onClose={() => setEdit(undefined)} onDone={load} />}
    </div>
  );
}
