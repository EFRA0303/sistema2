'use client';
import { Icon } from '@/components/Icon';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { L, fmtDate, opts, todayStr } from '@/lib/format';
import { CrudTable } from '../CrudTable';
import { AuthImage, Empty, Err, Modal, Pill, openFile } from '../ui';
import type { TabProps } from './tabs1';
import { Select } from '@/components/Select';

/* ───── Fotografías de evolución ───── */
export function PhotosTab({ patientId, reload }: TabProps) {
  const { can } = useAuth();
  const [photos, setPhotos] = useState<any[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [cmp, setCmp] = useState(false);
  const [view, setView] = useState<any>();
  const [stageF, setStageF] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ stage: 'before', bodyArea: '', takenAt: todayStr(), notes: '' });
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => api('/patient-files', { query: { patientId, kind: 'photo', limit: 500 } }).then((r) => setPhotos(r.data)), [patientId]);
  useEffect(() => { load(); }, [load]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const files = fileRef.current?.files; if (!files?.length) { setErr('Seleccione una fotografía'); return; }
    setBusy(true); setErr('');
    try {
      for (const f of Array.from(files)) {
        const fd = new FormData(); fd.set('file', f); fd.set('patientId', patientId); fd.set('kind', 'photo');
        Object.entries(form).forEach(([k, v]) => v && fd.set(k, v));
        await upload('/patient-files/upload', fd);
      }
      if (fileRef.current) fileRef.current.value = ''; setForm((x) => ({ ...x, notes: '' })); await load(); reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function del(p: any) { if (!confirm('¿Eliminar esta fotografía?')) return; await api(`/patient-files/${p.id}`, { method: 'DELETE' }); setSel((s) => s.filter((x) => x !== p.id)); load(); reload(); }
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s.slice(-1), id]));
  const byStage = (st: string) => photos.filter((p) => p.stage === st);
  const pair = sel.map((id) => photos.find((p) => p.id === id)).filter(Boolean);

  return (
    <div className="stack">
      {can('files', 'create') && (
        <form className="card no-print" onSubmit={send}>
          <h3>Subir fotografías</h3>
          <div className="form">
            <div><label className="f">Etapa</label><Select className="input" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>{opts('stage').map((o) => <option key={o.value} value={o.value}>{o.label} del tratamiento</option>)}</Select></div>
            <div><label className="f">Zona corporal</label><input className="input" value={form.bodyArea} onChange={(e) => setForm({ ...form, bodyArea: e.target.value })} placeholder="Abdomen, muslo…" /></div>
            <div><label className="f">Fecha</label><input className="input" type="date" value={form.takenAt} onChange={(e) => setForm({ ...form, takenAt: e.target.value })} /></div>
            <div><label className="f">Archivo(s) JPG/PNG/WEBP</label><input ref={fileRef} className="input" type="file" accept="image/jpeg,image/png,image/webp" multiple /></div>
            <div className="full"><label className="f">Notas</label><input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <Err msg={err} /><div style={{ marginTop: 12 }}><button className="btn primary" disabled={busy}>{busy ? 'Subiendo…' : 'Subir'}</button></div>
        </form>
      )}
      <div className="row between wrap">
        <div className="row"><Select className="input" style={{ width: 'auto' }} value={stageF} onChange={(e) => setStageF(e.target.value)}><option value="">Todas las etapas</option>{opts('stage').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
          <span className="small muted">Seleccione 2 fotos para compararlas</span></div>
        <button className="btn primary" disabled={sel.length !== 2} onClick={() => setCmp(true)}>Comparar seleccionadas ({sel.length}/2)</button>
      </div>
      {!photos.length && <div className="card"><Empty>Sin fotografías todavía</Empty></div>}
      {['before', 'during', 'after'].filter((s) => !stageF || s === stageF).map((st) => byStage(st).length > 0 && (
        <div key={st} className="card"><h3>{L.stage[st]} del tratamiento <span className="muted small">({byStage(st).length})</span></h3>
          <div className="photo-grid">
            {byStage(st).map((p) => (
              <div key={p.id} className={'photo' + (sel.includes(p.id) ? ' sel' : '')} onClick={() => toggle(p.id)}>
                <AuthImage id={p.id} alt={p.title} />
                <div><b>{fmtDate(p.takenAt)}</b>{p.bodyArea ? ` · ${p.bodyArea}` : ''}
                  <div className="row between no-print"><button className="btn link" onClick={(e) => { e.stopPropagation(); setView(p); }}>Ver</button>{can('files', 'delete') && <button className="btn link icon-del" title="Eliminar" aria-label="Eliminar" onClick={(e) => { e.stopPropagation(); del(p); }}><Icon name="trash" size={16} /></button>}</div></div>
              </div>
            ))}
          </div>
        </div>
      ))}
      {cmp && pair.length === 2 && (
        <Modal title="Comparación visual" onClose={() => setCmp(false)} wide>
          <div className="grid g2">{[...pair].sort((a: any, b: any) => a.takenAt.localeCompare(b.takenAt)).map((p: any) => (
            <div key={p.id}><AuthImage id={p.id} style={{ width: '100%', borderRadius: 10 }} /><div className="row between" style={{ marginTop: 6 }}><b>{fmtDate(p.takenAt)}</b><Pill value="info" label={L.stage[p.stage]} /></div><div className="small muted">{p.bodyArea} {p.notes}</div></div>
          ))}</div>
        </Modal>
      )}
      {view && <Modal title={`${L.stage[view.stage]} · ${fmtDate(view.takenAt)}`} onClose={() => setView(undefined)} wide><AuthImage id={view.id} style={{ width: '100%', borderRadius: 10 }} /><p className="muted">{view.bodyArea} {view.notes}</p></Modal>}
    </div>
  );
}

/* ───── Documentos y consentimientos ───── */
export function DocumentsTab({ patientId, reload }: TabProps) {
  const { can } = useAuth();
  const [docs, setDocs] = useState<any[]>([]);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const load = useCallback(() => api('/patient-files', { query: { patientId, kind: 'document', limit: 500 } }).then((r) => setDocs(r.data)), [patientId]);
  useEffect(() => { if (can('files')) load(); }, [load, can]);

  async function send(e: React.FormEvent) {
    e.preventDefault(); const f = fileRef.current?.files?.[0]; if (!f) { setErr('Seleccione un archivo'); return; }
    setBusy(true); setErr('');
    try {
      const fd = new FormData(); fd.set('file', f); fd.set('patientId', patientId); fd.set('kind', 'document'); fd.set('title', title || f.name);
      await upload('/patient-files/upload', fd); setTitle(''); if (fileRef.current) fileRef.current.value = ''; load(); reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="stack">
      {can('consents') && (
        <div className="card"><h3>Consentimientos informados</h3>
          <CrudTable endpoint="consents" module="consents" noun="consentimiento" addLabel="Nuevo consentimiento" query={{ patientId }} fixed={{ patientId }} onChange={reload}
            fields={[{ name: 'title', label: 'Título', required: true, full: true }, { name: 'treatmentId', label: 'Tratamiento', type: 'select', optionsFrom: { endpoint: 'treatments', label: (r) => r.name } }, { name: 'notes', label: 'Notas', type: 'textarea' }]}
            columns={[{ key: 'title', label: 'Consentimiento' }, { key: 't', label: 'Tratamiento', render: (r) => r.treatment?.name ?? '—' }, { key: 'status', label: 'Estado', render: (r) => <Pill value={r.status} label={L.consent[r.status]} /> }, { key: 'signedAt', label: 'Firmado', render: (r) => fmtDate(r.signedAt) }]}
            rowActions={(r, rl) => (<>
              {r.status === 'pending' && can('consents', 'edit') && <button className="btn link" onClick={async () => { await api(`/consents/${r.id}/sign`, { method: 'PATCH', body: {} }); rl(); }}>Marcar firmado</button>}
              {r.status === 'signed' && can('consents', 'authorize') && <button className="btn link" onClick={async () => { if (confirm('¿Revocar este consentimiento?')) { await api(`/consents/${r.id}/revoke`, { method: 'PATCH' }); rl(); } }}>Revocar</button>}
            </>)} />
        </div>
      )}
      {can('files') && (
        <div className="card"><h3>Documentos adjuntos</h3>
          {can('files', 'create') && (
            <form className="row wrap no-print" onSubmit={send} style={{ marginBottom: 12 }}>
              <input className="input" style={{ width: 220 }} placeholder="Título (opcional)" value={title} onChange={(e) => setTitle(e.target.value)} />
              <input ref={fileRef} className="input" style={{ width: 280 }} type="file" accept="application/pdf,image/*" />
              <button className="btn primary" disabled={busy}>{busy ? 'Subiendo…' : 'Adjuntar'}</button>
            </form>
          )}
          <Err msg={err} />
          <div className="table-wrap"><table className="t"><thead><tr><th>Documento</th><th>Archivo</th><th>Fecha</th><th>Tamaño</th><th /></tr></thead>
            <tbody>{docs.map((d) => (
              <tr key={d.id}><td><b>{d.title}</b></td><td>{d.originalName}</td><td>{fmtDate(d.takenAt)}</td><td>{Math.round(d.size / 1024)} KB</td>
                <td className="right nowrap"><button className="btn link" onClick={() => openFile(d.id)}>Abrir</button>
                  {can('files', 'delete') && <button className="btn link icon-del" title="Eliminar" aria-label="Eliminar" onClick={async () => { if (confirm('¿Eliminar documento?')) { await api(`/patient-files/${d.id}`, { method: 'DELETE' }); load(); reload(); } }}><Icon name="trash" size={16} /></button>}</td></tr>
            ))}</tbody></table>{!docs.length && <Empty>Sin documentos adjuntos</Empty>}</div>
        </div>
      )}
    </div>
  );
}
