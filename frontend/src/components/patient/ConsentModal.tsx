'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, fileUrl, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { Err } from '../ui';

const OK = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX = 15 * 1024 * 1024;
const STEPS = [25, 50, 75, 100, 125, 150, 200, 250, 300];
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const isPdf = (mime: string, name = '') => mime === 'application/pdf' || /\.pdf$/i.test(name);
const hhmm = (d: string) => new Date(d).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/La_Paz' });
const PDFI = <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M14 2v5h5" fill="none" stroke="currentColor" strokeWidth="1.6" /><text x="12" y="17" fontSize="5.4" fontWeight="800" fill="currentColor" textAnchor="middle">PDF</text></svg>;
const IMGI = <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="m4 18 5-5 4 4 3-3 4 4" /></svg>;
const UP = <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4" /><path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" /></svg>;
const DL = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M8 11l4 4 4-4" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg>;

export interface ConsentGroup { key: string; id: string; name: string; code: string | null; rows: any[] }

/** Vista previa del archivo seleccionado: zoom por pasos, ajustar al ancho y páginas (PDF) */
function Preview({ file, full, onFull, onClose, nav }: { file: any; full?: boolean; onFull?: () => void; onClose?: () => void; nav?: { i: number; n: number; prev: () => void; next: () => void } }) {
  const box = useRef<HTMLDivElement>(null); const cv = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState(''); const [doc, setDoc] = useState<any>(null); const [pages, setPages] = useState(1); const [page, setPage] = useState(1);
  const manual = useRef(false); const [zoom, setZoom] = useState(1); const [nat, setNat] = useState(0); const [err, setErr] = useState(''); const [busy, setBusy] = useState(true);
  const pdf = isPdf(file.mimeType, file.originalName);

  useEffect(() => {
    let dead = false, u = ''; setBusy(true); setErr(''); setDoc(null); setPage(1); setPages(1); setNat(0); setUrl('');
    (async () => {
      try {
        u = await fileUrl(file.id);
        if (pdf) {
          const buf = await (await fetch(u)).arrayBuffer();
          const lib: any = await import('pdfjs-dist');
          lib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.js', import.meta.url).toString();
          const d = await lib.getDocument({ data: buf }).promise; if (dead) return;
          const p1 = await d.getPage(1); const w = p1.getViewport({ scale: 1 }).width;
          setDoc(d); setPages(d.numPages); setNat(w);
        }
        if (!dead) setUrl(u);
      } catch { if (!dead) setErr('No se pudo mostrar el archivo. Puedes descargarlo.'); }
      finally { if (!dead) setBusy(false); }
    })();
    return () => { dead = true; if (u) URL.revokeObjectURL(u); };
  }, [file.id, pdf]);   // eslint-disable-line react-hooks/exhaustive-deps

  const fit = useCallback((w = nat) => { const cw = (box.current?.clientWidth ?? 0) - 32; if (w > 0 && cw > 0) setZoom(Math.max(0.25, Math.min(3, cw / w))); }, [nat]);
  useEffect(() => { if (nat) fit(nat); }, [nat]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!full) return; const h = () => { if (!manual.current) fit(); }; window.addEventListener('resize', h); return () => window.removeEventListener('resize', h); }, [full, fit]);

  useEffect(() => {
    if (!doc || !cv.current) return; let task: any, dead = false;
    (async () => {
      const pg = await doc.getPage(page); if (dead || !cv.current) return;
      const dpr = window.devicePixelRatio || 1; const vp = pg.getViewport({ scale: zoom * dpr }); const c = cv.current;
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.style.width = `${Math.floor(vp.width / dpr)}px`; c.style.height = `${Math.floor(vp.height / dpr)}px`;
      task = pg.render({ canvasContext: c.getContext('2d')!, viewport: vp }); try { await task.promise; } catch { /* cancelado */ }
    })();
    return () => { dead = true; try { task?.cancel(); } catch { /* */ } };
  }, [doc, page, zoom]);

  const pct = Math.round(zoom * 100);
  const step = (dir: 1 | -1) => { manual.current = true; const t = dir > 0 ? STEPS.find((s) => s > pct) : [...STEPS].reverse().find((s) => s < pct); if (t) setZoom(t / 100); };
  async function download() {
    try { const u = await fileUrl(file.id); const a = document.createElement('a'); a.href = u; a.download = file.originalName; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); } catch (e: any) { setErr(e.message); }
  }
  const zoomBtns = <>
    <button type="button" className="btn icon" aria-label="Alejar" disabled={pct <= STEPS[0]} onClick={() => step(-1)}>−</button>
    <span className="cm-zoom" aria-live="polite">{pct}%</span>
    <button type="button" className="btn icon" aria-label="Acercar" disabled={pct >= STEPS[STEPS.length - 1]} onClick={() => step(1)}>+</button>
  </>;
  const dlBtn = <button type="button" className="btn cm-dl" title="Descargar" aria-label="Descargar" onClick={download}>{DL} <span className="cm-dlt">Descargar</span></button>;
  const body = <>
    <div ref={box} className="cm-view">
      {busy && <div className="muted cm-ph">Cargando vista previa…</div>}
      {err && <div className="cm-ph bad">{err}</div>}
      {!busy && !err && (pdf ? <canvas ref={cv} className="cm-page" /> : url && <img className="cm-page" src={url} alt={file.originalName} style={nat ? { width: nat * zoom } : { maxWidth: '100%' }} onLoad={(e) => setNat((e.target as HTMLImageElement).naturalWidth)} />)}
    </div>
    {((pdf && pages > 1) || (full && nav && nav.n > 1)) && <div className="cm-pg">
      {full && nav && nav.n > 1 && <span className="cm-pgs"><button type="button" className="btn icon" aria-label="Archivo anterior" disabled={nav.i <= 0} onClick={() => { manual.current = false; nav.prev(); }}>‹</button><span>Archivo {nav.i + 1} de {nav.n}</span><button type="button" className="btn icon" aria-label="Archivo siguiente" disabled={nav.i >= nav.n - 1} onClick={() => { manual.current = false; nav.next(); }}>›</button></span>}
      {pdf && pages > 1 && <span className="cm-pgs"><button type="button" className="btn icon" aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button><span>Página {page} de {pages}</span><button type="button" className="btn icon" aria-label="Página siguiente" disabled={page >= pages} onClick={() => setPage(page + 1)}>›</button></span>}
    </div>}
  </>;
  if (full) return (
    <div className="cm-fbox">
      <div className="cm-ftop"><b className="cm-fttl" title={file.originalName}>{file.originalName}</b><div className="cm-ftools">{zoomBtns}{dlBtn}<button type="button" className="btn cm-fx" aria-label="Cerrar documento" onClick={onClose}>✕<span className="cm-dlt"> Cerrar</span></button></div></div>
      {body}
    </div>
  );
  return (
    <div className="cm-prev">
      <div className="cm-tools">{zoomBtns}<i className="cm-sep" /><button type="button" className="btn cm-fullbtn" onClick={onFull}><span className="cm-l1">Ver documento completo</span><span className="cm-l2">Ver completo</span></button>{dlBtn}</div>
      {body}
    </div>
  );
}

/** Consentimiento informado de una compra: se adjunta el PDF firmado o fotos de todas sus páginas */
export function ConsentModal({ patientId, group, consent, onClose, onSaved }: { patientId: string; group: ConsentGroup; consent: any | null; onClose: () => void; onSaved: () => void }) {
  const { can } = useAuth();
  const canEdit = can('consents', 'edit') && can('files', 'create'); const canDel = can('files', 'delete');
  const [cur, setCur] = useState<any | null>(consent); const [files, setFiles] = useState<any[]>([]); const [loaded, setLoaded] = useState(false);
  const [sel, setSel] = useState(''); const [adding, setAdding] = useState(false); const [full, setFull] = useState(false);
  const [staged, setStaged] = useState<{ file: File; url: string }[]>([]);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [drag, setDrag] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => { if (consent) setCur(consent); }, [consent]);
  const loadFiles = useCallback(async (pick?: string) => {
    if (!cur) { setFiles([]); setLoaded(true); return; }
    try { const r = await api('/patient-files', { query: { patientId, consentId: cur.id, limit: 50 } }); let data = r.data as any[];
      // Archivos subidos con otro nombre (versiones anteriores): se renombran al formato Consentimiento_<paciente>_ID-<servicio>
      if (canEdit && data.some((x) => !/^Consentimiento_/.test(x.originalName))) data = await api('/patient-files/consent-rename', { method: 'POST', body: { consentId: cur.id, serviceLabel: group.id } }).catch(() => data);
      const l = [...data].sort((a: any, b: any) => +new Date(a.createdAt) - +new Date(b.createdAt)); setFiles(l); setSel((s) => pick ?? (l.some((x: any) => x.id === s) ? s : l[0]?.id ?? '')); }
    catch (e: any) { setErr(e.message); } finally { setLoaded(true); }
  }, [cur, patientId, canEdit, group.id]);
  useEffect(() => { loadFiles(); }, [loadFiles]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') (full ? setFull(false) : onClose()); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose, full]);
  useEffect(() => () => staged.forEach((s) => URL.revokeObjectURL(s.url)), []);   // eslint-disable-line react-hooks/exhaustive-deps

  function add(list: FileList | File[] | null) {
    if (!list) return; setErr(''); const next: { file: File; url: string }[] = [];
    for (const f of Array.from(list)) {
      if (!OK.includes(f.type)) { setErr(`«${f.name}»: solo se permite PDF, JPG o PNG.`); continue; }
      if (f.size > MAX) { setErr(`«${f.name}» supera los 15 MB.`); continue; }
      next.push({ file: f, url: URL.createObjectURL(f) });
    }
    if (next.length) setStaged((s) => [...s, ...next]);
  }
  const drop = (i: number) => setStaged((s) => { URL.revokeObjectURL(s[i].url); return s.filter((_, k) => k !== i); });
  function cancelAdd() { staged.forEach((s) => URL.revokeObjectURL(s.url)); setStaged([]); setAdding(false); setErr(''); }
  async function removeSaved(f: any) {
    if (!confirm(`¿Quitar «${f.originalName}» del consentimiento?`)) return; setErr('');
    try {
      await api(`/patient-files/${f.id}`, { method: 'DELETE' });
      const left = files.filter((x) => x.id !== f.id); setFiles(left); if (sel === f.id) setSel(left[0]?.id ?? '');
      if (!left.length && cur?.status === 'signed') await api(`/consents/${cur.id}/reopen`, { method: 'PATCH', body: {} });
      onSaved();
    } catch (e: any) { setErr(e.message); }
  }
  async function save() {
    setErr('');
    if (!staged.length) return setErr('Adjunta al menos un archivo del consentimiento.');
    setBusy(true);
    try {
      let c = cur;
      if (!c) { c = await api('/consents', { method: 'POST', body: { patientId, title: `Consentimiento · ${group.name}${group.code ? ` (${group.code})` : ''}`, purchaseKey: group.key, treatmentId: group.rows[0]?.treatmentId ?? null } }); setCur(c); }
      let first = files[0]?.id as string | undefined, last = '';
      for (const s of staged) {   // uno por uno: así cada archivo recibe su número (_02, _03…) sin pisar a los anteriores
        const fd = new FormData(); fd.append('file', s.file); fd.append('patientId', patientId); fd.append('kind', 'document'); fd.append('consentId', c.id); fd.append('serviceLabel', group.id);
        const saved = await upload('/patient-files/upload', fd); first = first ?? saved.id; last = saved.id;
      }
      if (c.status !== 'signed') { const u = await api(`/consents/${c.id}/sign`, { method: 'PATCH', body: { documentFileId: first ?? null } }); setCur(u); }
      staged.forEach((s) => URL.revokeObjectURL(s.url)); setStaged([]); setAdding(false);
      await loadFiles(last); onSaved();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const view = loaded && files.length > 0 && !adding; const signed = cur?.status === 'signed' && files.length > 0;
  const chosen = files.find((f) => f.id === sel) ?? files[0];
  const dz = <>
    <div className={'cm-drop' + (drag ? ' on' : '')} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}>
      {UP}<b>Arrastra un PDF o imágenes aquí</b>
      <button type="button" className="btn" onClick={() => inp.current?.click()}>Seleccionar archivos</button>
      <small className="muted">PDF, JPG o PNG · hasta 15 MB</small>
      <input ref={inp} type="file" hidden multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
    </div>
    <div className="cm-list">
      {staged.map((s, i) => <div key={s.url} className="cm-file"><span className="cm-ic">{isPdf(s.file.type, s.file.name) ? PDFI : IMGI}</span>
        <div className="cm-nm"><b>{s.file.name}</b><small className="muted">Listo para guardar · {kb(s.file.size)}</small></div>
        <a className="btn link" href={s.url} target="_blank" rel="noopener noreferrer">Ver archivo</a>
        <button type="button" className="cm-x" aria-label={`Quitar ${s.file.name}`} onClick={() => drop(i)}>✕</button></div>)}
    </div>
    <Err msg={err} />
    <div className="cm-foot">{(adding || !files.length) && <button type="button" className="btn" onClick={() => (adding ? cancelAdd() : onClose())}>Cancelar</button>}<button type="button" className="btn primary" disabled={busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar consentimiento'}</button></div>
  </>;

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal wide cm-modal' + (view ? ' cm-wide' : '')} role="dialog" aria-label="Consentimiento informado">
        <div className="cm-top">
          <div><h2>Consentimiento informado</h2>
            <div className="cm-sub"><span>{group.name}{group.code ? ` · ${group.code}` : ''} · ID {group.id}</span><span className={'pill ' + (signed ? 'ok' : 'warn')}>{signed ? 'Consentimiento adjuntado' : 'Pendiente de adjuntar'}</span></div></div>
          <div className="cm-tr">{view && canEdit && <button type="button" className="btn cm-add" onClick={() => { setErr(''); setAdding(true); }}>+ Adjuntar otro archivo</button>}<button type="button" className="btn sm" aria-label="Cerrar" onClick={onClose}>✕</button></div>
        </div>
        {!loaded ? <div className="muted" style={{ padding: 20 }}>Cargando…</div> : view ? (
          <div className="cm-grid">
            <div className="cm-left"><h3 className="cm-h">Archivos adjuntos <span className="cm-n">{files.length}</span></h3>
              <div className="cm-list">{files.map((f) => <div key={f.id} role="button" tabIndex={0} className={'cm-file sel' + (f.id === chosen?.id ? ' on' : '')} onClick={() => setSel(f.id)} onKeyDown={(e) => e.key === 'Enter' && setSel(f.id)}>
                <span className="cm-ic">{isPdf(f.mimeType, f.originalName) ? PDFI : IMGI}</span>
                <div className="cm-nm"><b title={f.originalName}>{f.originalName}</b><small className="muted">Subido el {fmtDate(f.createdAt)} · {hhmm(f.createdAt)}</small></div>
                {canEdit && canDel && <button type="button" className="cm-x" aria-label={`Quitar ${f.originalName}`} onClick={(e) => { e.stopPropagation(); removeSaved(f); }}>✕</button>}</div>)}</div>
              <Err msg={err} /></div>
            <div className="cm-right"><h3 className="cm-h">Vista previa</h3>{chosen && <Preview key={chosen.id} file={chosen} onFull={() => setFull(true)} />}</div>
          </div>
        ) : canEdit ? <div className="cm-up"><h3 className="cm-h">{adding ? 'Adjuntar otro archivo' : 'Adjuntar consentimiento firmado'}</h3><p className="muted" style={{ margin: '0 0 10px' }}>Sube el PDF firmado o fotos de todas sus páginas.</p>{dz}</div>
          : <div className="muted" style={{ padding: 20 }}>Aún no hay consentimiento adjuntado.</div>}
      </div>
      {full && chosen && <div className="cm-full" role="dialog" aria-modal="true" aria-label="Documento completo" onMouseDown={(e) => e.target === e.currentTarget && setFull(false)}>
        <Preview key={'full' + chosen.id} file={chosen} full onClose={() => setFull(false)} nav={{ i: files.findIndex((f) => f.id === chosen.id), n: files.length, prev: () => { const i = files.findIndex((f) => f.id === chosen.id); if (i > 0) setSel(files[i - 1].id); }, next: () => { const i = files.findIndex((f) => f.id === chosen.id); if (i < files.length - 1) setSel(files[i + 1].id); } }} />
      </div>}
    </div>
  );
}
