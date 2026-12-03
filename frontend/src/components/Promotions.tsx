'use client';
import { useEffect, useState } from 'react';
import { api, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { avatarUrl } from './Avatar';
import { Icon } from './Icon';
import { Select } from './Select';
import { Err, Modal } from './ui';
import { fmtDate } from '@/lib/format';
import { currencySymbol } from '@/lib/currency';
import { PROMO_STATE, PROMO_TYPE, promoBadge, promoState, type PromoState } from '@/lib/promo';

const norm = (x: string) => (x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const range = (p: any) => (p.startsOn && p.endsOn ? `${fmtDate(p.startsOn)} - ${fmtDate(p.endsOn)}` : p.startsOn ? `Desde ${fmtDate(p.startsOn)}` : p.endsOn ? `Hasta ${fmtDate(p.endsOn)}` : 'Sin fecha límite');

/** Lista de casillas con «Todos»: lista vacía = aplica a todos. */
function PickList({ title, all, items, value, onChange }: { title: string; all: string; items: { id: string; name: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  const every = value.length === 0;
  return (
    <div className="pr-list">
      <div className="pr-list-h">{title}</div>
      <label className="pr-chk"><input type="checkbox" checked={every} onChange={() => onChange(every ? items.slice(0, 1).map((i) => i.id) : [])} /> <b>{all}</b></label>
      {items.map((i) => (
        <label key={i.id} className="pr-chk"><input type="checkbox" checked={every || value.includes(i.id)} onChange={(e) => {
          const cur = every ? items.map((x) => x.id) : value;
          const next = e.target.checked ? [...cur, i.id] : cur.filter((x) => x !== i.id);
          if (!next.length) return;                                   // al menos uno: para quitar todos, apague el botón de arriba
          onChange(next.length === items.length ? [] : next);
        }} /> {i.name}</label>
      ))}
      {!items.length && <div className="small muted">No hay registros activos.</div>}
    </div>
  );
}

function PromoForm({ initial, treatments, packages, onClose, onDone }: { initial?: any; treatments: any[]; packages: any[]; onClose: () => void; onDone: () => void }) {
  const [tab, setTab] = useState<'info' | 'apply'>('info');
  const [f, setF] = useState<any>({
    name: initial?.name ?? '', description: initial?.description ?? '', promoType: initial?.promoType ?? 'percent', promoValue: initial ? (Number(initial.promoValue) || Number(initial.discountPercent) || '') : '',
    startsOn: initial?.startsOn ?? '', endsOn: initial?.endsOn ?? '', active: initial?.active ?? true,
    appliesTreatments: initial?.appliesTreatments ?? true, appliesPackages: initial?.appliesPackages ?? true, treatmentIds: initial?.treatmentIds ?? [], packageIds: initial?.packageIds ?? [],
  });
  const [photo, setPhoto] = useState<{ file?: File; remove?: boolean }>({}); const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!photo.file) { setPreview(null); return; } const u = URL.createObjectURL(photo.file); setPreview(u); return () => URL.revokeObjectURL(u); }, [photo.file]);
  const cover = preview ?? (!photo.remove && initial?.id ? avatarUrl('promotions', initial.id, initial.photoAt) : null);
  const two = f.promoType === 'two_for_one';
  const set = (patch: any) => setF((x: any) => ({ ...x, ...patch }));
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (!f.name.trim()) { setTab('info'); return setErr('Escriba el nombre de la promoción.'); }
    if (!two && !(Number(f.promoValue) > 0)) { setTab('info'); return setErr(f.promoType === 'percent' ? 'Indique el porcentaje de descuento.' : 'Indique el monto de descuento.'); }
    if (f.startsOn && f.endsOn && f.endsOn < f.startsOn) { setTab('info'); return setErr('La fecha de finalización no puede ser anterior a la de inicio.'); }
    if (!two && !f.appliesTreatments && !f.appliesPackages) { setTab('apply'); return setErr('Elija a qué aplica: tratamientos, paquetes o ambos.'); }
    setBusy(true);
    try {
      const body = { ...f, name: f.name.trim(), promoValue: two ? 0 : Number(f.promoValue), startsOn: f.startsOn || null, endsOn: f.endsOn || null, appliesTreatments: two ? true : f.appliesTreatments, appliesPackages: two ? false : f.appliesPackages };
      const saved: any = initial ? await api(`/promotions/${initial.id}`, { method: 'PATCH', body }) : await api('/promotions', { method: 'POST', body });
      const id = initial?.id ?? saved?.id;
      if (id && photo.file) { const fd = new FormData(); fd.append('file', photo.file); await upload(`/avatars/promotions/${id}`, fd); }
      else if (id && photo.remove && initial?.photoAt) await api(`/avatars/promotions/${id}`, { method: 'DELETE' });
      onDone(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={initial ? 'Editar promoción' : 'Crear promoción'} onClose={onClose}>
      <form onSubmit={go} className="stack">
        <div className="pr-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'info'} className={tab === 'info' ? 'on' : ''} onClick={() => setTab('info')}><Icon name="tag" size={16} /> Información</button>
          <button type="button" role="tab" aria-selected={tab === 'apply'} className={tab === 'apply' ? 'on' : ''} onClick={() => setTab('apply')}><Icon name="layers" size={16} /> Aplicación</button>
        </div>
        {tab === 'info' && (
          <div className="form">
            <div className="full"><label className="f req">Nombre de la promoción</label><input className="input" autoFocus placeholder="Ej. Black November" value={f.name} onChange={(e) => set({ name: e.target.value })} /></div>
            <div className="full"><label className="f">Descripción</label><textarea className="input" placeholder="Ej. Descuentos especiales en tratamientos y paquetes seleccionados." value={f.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></div>
            <div><label className="f req">Tipo de promoción</label><Select className="input" value={f.promoType} onChange={(e) => set({ promoType: e.target.value })}>{Object.entries(PROMO_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
            <div><label className="f req">Valor</label>
              {two ? <div className="input pr-fixed">Paga 1 sesión y recibe otra gratis</div>
                : <div className="pr-val"><input className="input" type="number" min="0" max={f.promoType === 'percent' ? 100 : undefined} step="0.01" placeholder={f.promoType === 'percent' ? 'Ej. 20' : 'Ej. 100'} value={f.promoValue} onChange={(e) => set({ promoValue: e.target.value })} /><span>{f.promoType === 'percent' ? '%' : currencySymbol()}</span></div>}</div>
            <div><label className="f">Fecha de inicio</label><input className="input" type="date" value={f.startsOn ?? ''} onChange={(e) => set({ startsOn: e.target.value })} /></div>
            <div><label className="f">Fecha de finalización</label><input className="input" type="date" min={f.startsOn || undefined} value={f.endsOn ?? ''} onChange={(e) => set({ endsOn: e.target.value })} /></div>
            <div><label className="f">Estado</label><label className="switch"><input type="checkbox" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /><i /><span>{f.active ? 'Activa' : 'Inactiva'}</span></label></div>
            <div className="full"><label className="f">Imagen de la promoción</label>
              <div className="pkg-photo"><div className="pkg-cover sm">{cover ? <img src={cover} alt="" /> : <Icon name="tag" size={30} />}</div>
                <div className="stack" style={{ gap: 6 }}>
                  <label className="btn sm">{cover ? 'Cambiar imagen' : 'Subir imagen'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) setPhoto({ file }); e.target.value = ''; }} /></label>
                  {cover && <button type="button" className="btn sm danger" onClick={() => setPhoto({ remove: true })}><Icon name="trash" size={15} /> Quitar</button>}
                  <small className="muted">JPG, PNG o WEBP. Se recorta en formato horizontal.</small>
                </div></div></div>
          </div>
        )}
        {tab === 'apply' && (
          <div className="stack" style={{ gap: 12 }}>
            <div className="pr-apply-h"><Icon name="layers" size={17} /> Aplicar promoción a:</div>
            {two && <div className="small muted">El 2x1 se aplica a sesiones de tratamientos (paga 1 y recibe otra del mismo tratamiento). No aplica a paquetes.</div>}
            <div className="pr-apply">
              <button type="button" className={(two || f.appliesTreatments) ? 'on' : ''} disabled={two} aria-pressed={two || f.appliesTreatments} onClick={() => set({ appliesTreatments: !f.appliesTreatments })}><Icon name="catalog" size={20} /> Tratamientos individuales</button>
              <button type="button" className={!two && f.appliesPackages ? 'on' : ''} disabled={two} aria-pressed={!two && f.appliesPackages} onClick={() => set({ appliesPackages: !f.appliesPackages })}><Icon name="layers" size={20} /> Paquetes</button>
            </div>
            <div className="pr-cols">
              {(two || f.appliesTreatments) ? <PickList title="Selecciona los tratamientos:" all="Todos los tratamientos" items={treatments} value={f.treatmentIds} onChange={(v) => set({ treatmentIds: v })} /> : <div className="pr-list off">No aplica a tratamientos sueltos.</div>}
              {!two && f.appliesPackages ? <PickList title="Selecciona los paquetes:" all="Todos los paquetes" items={packages} value={f.packageIds} onChange={(v) => set({ packageIds: v })} /> : <div className="pr-list off">No aplica a paquetes.</div>}
            </div>
          </div>
        )}
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button>
          {tab === 'info' ? <button type="button" className="btn" onClick={() => setTab('apply')}>Siguiente: Aplicación →</button> : null}
          <button className="btn primary" disabled={busy}>Guardar</button></div>
      </form>
    </Modal>
  );
}

function AppliesTo({ p }: { p: any }) {
  return (
    <div className="pr-app"><b>Aplica a:</b>
      <div>{p.appliesTreatments && <span><Icon name="catalog" size={15} /> Tratamientos{p.treatmentIds?.length ? ` (${p.treatmentIds.length})` : ''}</span>}{p.appliesPackages && <span><Icon name="layers" size={15} /> Paquetes{p.packageIds?.length ? ` (${p.packageIds.length})` : ''}</span>}</div>
    </div>
  );
}

function PromoDetail({ p, treatments, packages, used, onClose, onEdit }: { p: any; treatments: any[]; packages: any[]; used: number; onClose: () => void; onEdit?: () => void }) {
  const st = promoState(p); const cover = avatarUrl('promotions', p.id, p.photoAt);
  const names = (ids: string[], src: any[], all: string) => (ids?.length ? ids.map((id) => src.find((x) => x.id === id)?.name ?? '—').join(', ') : all);
  return (
    <Modal title={p.name} onClose={onClose}>
      <div className="stack">
        {cover && <div className="pkg-cover"><img src={cover} alt="" /></div>}
        <div className="row wrap"><span className="pr-badge">{promoBadge(p)}</span><span className="pill mute">{p.code ?? '—'}</span><span className={'pill ' + PROMO_STATE[st].pill}>{PROMO_STATE[st].label}</span>{used > 0 && <span className="pill mute">Usada en {used} compra(s)</span>}</div>
        {p.description && <div className="muted">{p.description}</div>}
        <dl className="pr-dl">
          <dt>Tipo</dt><dd>{PROMO_TYPE[p.promoType] ?? p.promoType}{p.promoType === 'two_for_one' ? ' · paga 1 sesión y recibe otra' : ''}</dd>
          <dt>Vigencia</dt><dd>{range(p)}</dd>
          <dt>Tratamientos</dt><dd>{p.appliesTreatments ? names(p.treatmentIds, treatments, 'Todos los tratamientos') : 'No aplica'}</dd>
          <dt>Paquetes</dt><dd>{p.appliesPackages ? names(p.packageIds, packages, 'Todos los paquetes') : 'No aplica'}</dd>
        </dl>
        <div className="row" style={{ justifyContent: 'flex-end' }}>{onEdit && <button className="btn" onClick={onEdit}><Icon name="pencil" size={15} /> Editar</button>}<button className="btn primary" onClick={onClose}>Cerrar</button></div>
      </div>
    </Modal>
  );
}

export function Promotions() {
  const { can } = useAuth();
  const [rows, setRows] = useState<any[]>([]); const [tr, setTr] = useState<any[]>([]); const [pk, setPk] = useState<any[]>([]); const [used, setUsed] = useState<Record<string, number>>({});
  const [flt, setFlt] = useState<'' | PromoState>(''); const [q, setQ] = useState(''); const [edit, setEdit] = useState<any>(); const [detail, setDetail] = useState<any>();
  const load = () => { api('/promotions', { query: { limit: 1000 } }).then((r) => setRows(r.data)); api('/promotions/stats/used').then(setUsed).catch(() => {}); };
  useEffect(() => {
    load();
    api('/treatments', { query: { limit: 500 } }).then((r) => setTr(r.data));
    api('/packages', { query: { custom: false, limit: 500 } }).then((r) => setPk(r.data));
  }, []);
  const count = (s: PromoState) => rows.filter((r) => promoState(r) === s).length;
  const shown = rows.filter((r) => !flt || promoState(r) === flt).filter((r) => { const k = norm(q.trim()); return !k || norm(`${r.code} ${r.name} ${r.description ?? ''} ${promoBadge(r)}`).includes(k); });
  const canEdit = can('catalog', 'edit');
  const chips: ['' | PromoState, string, number][] = [['', 'Todas', rows.length], ['active', 'Activas', count('active')], ['scheduled', 'Programadas', count('scheduled')], ['expired', 'Vencidas', count('expired')], ['inactive', 'Inactivas', count('inactive')]];
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="pr-bar">
        <div className="pr-chips">{chips.filter(([k, , n]) => k !== 'inactive' || n > 0).map(([k, l, n]) => <button key={k} className={(flt === k ? 'on ' : '') + (k || 'all')} onClick={() => setFlt(k)}>{k && <i />}{l} ({n})</button>)}</div>
        <input className="input grow" placeholder="Buscar promociones…" aria-label="Buscar promociones" value={q} onChange={(e) => setQ(e.target.value)} />
        {can('catalog', 'create') && <button className="btn primary" onClick={() => setEdit({})}>+ Nueva promoción</button>}
      </div>
      {!shown.length ? <div className="card muted">{rows.length ? 'Ninguna promoción coincide con el filtro.' : 'Aún no hay promociones. Cree la primera con «Nueva promoción».'}</div> : (
        <div className="pkg-grid">{shown.map((p) => {
          const st = promoState(p); const cover = avatarUrl('promotions', p.id, p.photoAt);
          return (
            <article key={p.id} className={'pkg-card' + (st === 'active' || st === 'scheduled' ? '' : ' off')}>
              <div className="pkg-cover">{cover ? <img src={cover} alt="" loading="lazy" /> : <Icon name="tag" size={44} />}
                <span className="pkg-code">{p.code ?? '—'}</span><span className="pkg-st"><span className={'pill ' + PROMO_STATE[st].pill}>{PROMO_STATE[st].label}</span></span></div>
              <div className="pkg-body">
                <div className="pr-title"><span className="pr-badge">{promoBadge(p)}</span><h3>{p.name}</h3></div>
                <div className="small muted pkg-desc" style={{ marginTop: 0 }}>{p.description || PROMO_TYPE[p.promoType]}</div>
                <div className="pr-range"><Icon name="calendar" size={15} /> Vigencia: {range(p)}</div>
                <AppliesTo p={p} />
                <div className="pkg-btns" style={{ marginTop: 'auto' }}><button className="btn primary" onClick={() => setDetail(p)}><Icon name="eye" size={16} /> Ver detalles</button>{canEdit && <button className="btn" onClick={() => setEdit(p)}><Icon name="pencil" size={16} /> Editar</button>}</div>
              </div>
            </article>
          );
        })}</div>
      )}
      {detail && <PromoDetail p={detail} treatments={tr} packages={pk} used={used[detail.id] ?? 0} onClose={() => setDetail(undefined)} onEdit={canEdit ? () => { setEdit(detail); setDetail(undefined); } : undefined} />}
      {edit && <PromoForm initial={edit.id ? edit : undefined} treatments={tr.filter((t) => t.active || edit.treatmentIds?.includes(t.id))} packages={pk.filter((x) => x.active || edit.packageIds?.includes(x.id))} onClose={() => setEdit(undefined)} onDone={load} />}
    </div>
  );
}
