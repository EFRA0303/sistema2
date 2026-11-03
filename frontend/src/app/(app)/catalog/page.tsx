'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CrudTable } from '@/components/CrudTable';
import { Err, Modal, Pill, Tabs } from '@/components/ui';
import { fmtDate, money } from '@/lib/format';

const active = (r: any) => <Pill value={r.active ? 'ok' : 'mute'} label={r.active ? 'Activo' : 'Inactivo'} />;

function PackageForm({ initial, treatments, onClose, onDone }: { initial?: any; treatments: any[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<any>({ name: initial?.name ?? '', description: initial?.description ?? '', price: initial?.price ?? '', validityDays: initial?.validityDays ?? 90, active: initial?.active ?? true });
  const [items, setItems] = useState<{ treatmentId: string; sessions: number }[]>(initial?.items ?? [{ treatmentId: '', sessions: 6 }]);
  const [err, setErr] = useState('');
  const sum = items.reduce((a, i) => a + (Number(treatments.find((t) => t.id === i.treatmentId)?.price) || 0) * i.sessions, 0);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    try {
      const body = { ...f, price: Number(f.price), validityDays: Number(f.validityDays), items: items.filter((i) => i.treatmentId) };
      if (initial) await api(`/packages/${initial.id}`, { method: 'PATCH', body }); else await api('/packages', { method: 'POST', body });
      onDone(); onClose();
    } catch (e: any) { setErr(e.message); }
  }
  return (
    <Modal title={initial ? 'Editar paquete' : 'Nuevo paquete'} onClose={onClose}>
      <form onSubmit={go} className="stack">
        <div className="form">
          <div><label className="f req">Nombre</label><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="f req">Precio del paquete (Bs)</label><input className="input" type="number" step="0.01" required value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></div>
          <div><label className="f">Vigencia (días)</label><input className="input" type="number" value={f.validityDays} onChange={(e) => setF({ ...f, validityDays: e.target.value })} /></div>
          <div><label className="f">Estado</label><label className="row"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Activo</label></div>
          <div className="full"><label className="f">Descripción</label><textarea className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
        </div>
        <div><label className="f">Tratamientos incluidos</label>
          {items.map((it, k) => (
            <div key={k} className="row" style={{ marginBottom: 6 }}>
              <select className="input" value={it.treatmentId} onChange={(e) => setItems((x) => x.map((y, i) => (i === k ? { ...y, treatmentId: e.target.value } : y)))}><option value="">— Tratamiento —</option>{treatments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
              <input className="input" style={{ width: 90 }} type="number" min="1" value={it.sessions} onChange={(e) => setItems((x) => x.map((y, i) => (i === k ? { ...y, sessions: Number(e.target.value) } : y)))} /><span className="small muted">ses.</span>
              <button type="button" className="btn link" onClick={() => setItems((x) => x.filter((_, i) => i !== k))}>✕</button>
            </div>
          ))}
          <button type="button" className="btn sm" onClick={() => setItems((x) => [...x, { treatmentId: '', sessions: 6 }])}>+ Agregar tratamiento</button>
          <div className="small muted" style={{ marginTop: 6 }}>Suma de sesiones sueltas: {money(sum)} {Number(f.price) > 0 && sum > 0 && `· ahorro ${money(sum - Number(f.price))}`}</div></div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary">Guardar</button></div>
      </form>
    </Modal>
  );
}

function Packages() {
  const { can } = useAuth();
  const [rows, setRows] = useState<any[]>([]); const [tr, setTr] = useState<any[]>([]); const [edit, setEdit] = useState<any>();
  const load = () => api('/packages', { query: { limit: 500 } }).then((r) => setRows(r.data));
  useEffect(() => { load(); api('/treatments', { query: { limit: 500 } }).then((r) => setTr(r.data)); }, []);
  const name = (id: string) => tr.find((t) => t.id === id)?.name ?? '?';
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: 'flex-end' }}>{can('catalog', 'create') && <button className="btn primary" onClick={() => setEdit({})}>+ Nuevo paquete</button>}</div>
      <div className="table-wrap"><table className="t"><thead><tr><th>Paquete</th><th>Incluye</th><th className="right">Precio</th><th>Vigencia</th><th>Estado</th><th /></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}><td><b>{r.name}</b><div className="small muted">{r.description}</div></td><td>{r.items.map((i: any) => `${name(i.treatmentId)} ×${i.sessions}`).join(' · ')}</td>
            <td className="right">{money(r.price)}</td><td>{r.validityDays} días</td><td>{active(r)}</td>
            <td className="right">{can('catalog', 'edit') && <button className="btn link" onClick={() => setEdit(r)}>Editar</button>}</td></tr>
        ))}</tbody></table></div>
      {edit && <PackageForm initial={edit.id ? edit : undefined} treatments={tr} onClose={() => setEdit(undefined)} onDone={load} />}
    </div>
  );
}

export default function CatalogPage() {
  const [tab, setTab] = useState('treatments');
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Tratamientos, paquetes y promociones</h1><p>Catálogo de servicios con duración, sesiones, indicaciones, contraindicaciones y precio</p></div></div>
      <Tabs tabs={[['treatments', 'Tratamientos'], ['packages', 'Paquetes'], ['promotions', 'Promociones']]} value={tab} onChange={setTab} />
      {tab === 'treatments' && (
        <CrudTable endpoint="treatments" module="catalog" noun="tratamiento" addLabel="Nuevo tratamiento" searchable allowDelete wide
          fields={[
            { name: 'name', label: 'Nombre', required: true }, { name: 'durationMinutes', label: 'Duración (min)', type: 'number', default: 45 },
            { name: 'sessions', label: 'Sesiones recomendadas', type: 'number', default: 10 }, { name: 'price', label: 'Precio por sesión (Bs)', type: 'number', step: '0.01', required: true },
            { name: 'description', label: 'Descripción', type: 'textarea' }, { name: 'indications', label: 'Indicaciones', type: 'textarea' },
            { name: 'contraindications', label: 'Contraindicaciones', type: 'textarea' }, { name: 'active', label: 'Estado', type: 'checkbox', placeholder: 'Activo', default: true },
          ]}
          columns={[{ key: 'name', label: 'Tratamiento', render: (r) => <b>{r.name}</b> }, { key: 'durationMinutes', label: 'Duración', render: (r) => `${r.durationMinutes} min` }, { key: 'sessions', label: 'Sesiones' },
            { key: 'price', label: 'Precio/sesión', right: true, render: (r) => money(r.price) }, { key: 'contra', label: 'Contraindicaciones', render: (r) => <span className="small">{r.contraindications || '—'}</span> }, { key: 'active', label: 'Estado', render: active }]} />
      )}
      {tab === 'packages' && <Packages />}
      {tab === 'promotions' && (
        <CrudTable endpoint="promotions" module="catalog" noun="promoción" addLabel="Nueva promoción" allowDelete={false}
          fields={[{ name: 'name', label: 'Nombre', required: true }, { name: 'discountPercent', label: 'Descuento (%)', type: 'number', step: '0.01', required: true }, { name: 'startsOn', label: 'Vigente desde', type: 'date' }, { name: 'endsOn', label: 'Vigente hasta', type: 'date' },
            { name: 'description', label: 'Descripción', type: 'textarea' }, { name: 'active', label: 'Estado', type: 'checkbox', placeholder: 'Activa', default: true }]}
          columns={[{ key: 'name', label: 'Promoción', render: (r) => <b>{r.name}</b> }, { key: 'discountPercent', label: 'Descuento', render: (r) => `${r.discountPercent}%` }, { key: 'v', label: 'Vigencia', render: (r) => `${fmtDate(r.startsOn)} → ${fmtDate(r.endsOn)}` }, { key: 'active', label: 'Estado', render: active }]} />
      )}
    </div>
  );
}
