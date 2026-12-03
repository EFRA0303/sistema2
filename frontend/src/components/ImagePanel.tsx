'use client';
import { useEffect, useRef, useState } from 'react';
import { API, getToken } from '@/lib/api';
import { Err, Modal } from '@/components/ui';

const UP = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>;
const LINK = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" /></svg>;
const CROP = <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14" /></svg>;
const OK = <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>;

/** Recorte 16:9 arrastrando y con zoom; devuelve un File WEBP/JPEG ya encuadrado. */
function Cropper({ src, onCancel, onApply }: { src: string; onCancel: () => void; onApply: (f: File) => void }) {
  const box = useRef<HTMLDivElement>(null); const img = useRef<HTMLImageElement | null>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null); const [zoom, setZoom] = useState(1); const [c, setC] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { const i = new Image(); i.onload = () => { img.current = i; setNat({ w: i.naturalWidth, h: i.naturalHeight }); setC({ x: i.naturalWidth / 2, y: i.naturalHeight / 2 }); }; i.src = src; }, [src]);
  if (!nat) return <div className="muted">Cargando…</div>;
  const sw = Math.min(nat.w, (nat.h * 16) / 9) / zoom; const sh = (sw * 9) / 16;
  const cl = (p: { x: number; y: number }, w = sw, h = sh) => ({ x: Math.min(Math.max(p.x, w / 2), nat.w - w / 2), y: Math.min(Math.max(p.y, h / 2), nat.h - h / 2) });
  const cc = cl(c); const W = box.current?.clientWidth || 600; const k = W / sw;
  const apply = () => {
    const cv = document.createElement('canvas'); cv.width = 960; cv.height = 540; cv.getContext('2d')!.drawImage(img.current!, cc.x - sw / 2, cc.y - sh / 2, sw, sh, 0, 0, 960, 540);
    cv.toBlob((b) => b && onApply(new File([b], 'portada.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.92);
  };
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div ref={box} className="ip-crop" onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!drag.current) return; const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y; drag.current = { x: e.clientX, y: e.clientY }; setC(cl({ x: cc.x - dx / k, y: cc.y - dy / k })); }}
        onPointerUp={() => { drag.current = null; }}>
        <img src={src} alt="" draggable={false} style={{ position: 'absolute', width: nat.w * k, height: nat.h * k, left: -(cc.x - sw / 2) * k, top: -(cc.y - sh / 2) * k, maxWidth: 'none' }} />
      </div>
      <div className="row" style={{ gap: 10, alignItems: 'center' }}><small className="muted">Zoom</small><input type="range" className="grow" min="1" max="4" step="0.05" value={zoom} aria-label="Zoom" onChange={(e) => setZoom(Number(e.target.value))} /></div>
      <small className="muted">Arrastra la imagen para encuadrarla. Se guarda en formato horizontal (16:9).</small>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onCancel}>Cancelar</button><button type="button" className="btn primary" onClick={apply}>{OK} Aplicar encuadre</button></div>
    </div>
  );
}

export function ImagePanel({ title = 'Imagen del tratamiento', onClose, onUse }: { title?: string; onClose: () => void; onUse: (f: File) => Promise<void> | void }) {
  const [tab, setTab] = useState<'file' | 'url'>('file'); const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null); const [prev, setPrev] = useState<string | null>(null);
  const [crop, setCrop] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [drop, setDrop] = useState(false);
  useEffect(() => { if (!file) { setPrev(null); return; } const u = URL.createObjectURL(file); setPrev(u); return () => URL.revokeObjectURL(u); }, [file]);
  const pick = (f?: File) => { setErr(''); if (!f) return; if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return setErr('Usa una imagen JPG, PNG o WEBP'); if (f.size > 9 * 1024 * 1024) return setErr('La imagen pesa más de 9 MB'); setFile(f); };
  async function preview() {
    setErr(''); if (!url.trim()) return setErr('Pega el enlace de la imagen'); setBusy(true);
    try {
      const res = await fetch(`${API}/avatars/fetch-url`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) }, body: JSON.stringify({ url: url.trim() }) });
      if (!res.ok) { let m = 'No se pudo cargar la imagen'; try { const j = await res.json(); m = Array.isArray(j.message) ? j.message.join(', ') : j.message || m; } catch { /* sin cuerpo */ } throw new Error(m); }
      const b = await res.blob(); const ext = b.type.includes('png') ? 'png' : b.type.includes('webp') ? 'webp' : 'jpg';
      if (!/^image\/(png|jpe?g|webp)$/.test(b.type)) throw new Error('Ese formato no es compatible (usa JPG, PNG o WEBP)');
      setFile(new File([b], `enlace.${ext}`, { type: b.type }));
    } catch (e: any) { setFile(null); setErr(e.message); } finally { setBusy(false); }
  }
  async function use() { if (!file) return; setBusy(true); setErr(''); try { await onUse(file); onClose(); } catch (e: any) { setErr(e.message); setBusy(false); } }
  const preBlock = file && prev && (crop ? <Cropper src={prev} onCancel={() => setCrop(false)} onApply={(f) => { setFile(f); setCrop(false); }} /> : (
    <div className="ip-prev">
      <div className="ip-img"><img src={prev} alt="Vista previa" /></div>
      <div className="stack" style={{ gap: 10 }}>
        <div className="row between"><div><b>Vista previa</b><div className="small muted">Comprueba la imagen antes de utilizarla.</div></div><button type="button" className="btn sm" aria-label="Quitar" onClick={() => setFile(null)}>✕</button></div>
        <button type="button" className="btn" onClick={() => setCrop(true)}>{CROP} Ajustar encuadre</button>
        {tab === 'file' && <label className="btn">Cambiar archivo<input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label>}
        <button type="button" className="btn primary" disabled={busy} onClick={use}>{OK} {busy ? 'Guardando…' : 'Usar imagen'}</button>
        <small className="muted">Se guardará una copia en el sistema (WebP); ya no depende del enlace.</small>
      </div>
    </div>));
  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="stack" style={{ gap: 14 }}>
        <p className="muted" style={{ margin: 0 }}>Sube una imagen o utiliza un enlace directo.</p>
        <div className="ip-tabs" role="tablist"><button type="button" role="tab" aria-selected={tab === 'file'} className={tab === 'file' ? 'on' : ''} onClick={() => { setTab('file'); setFile(null); setErr(''); }}>{UP} Subir archivo</button>
          <button type="button" role="tab" aria-selected={tab === 'url'} className={tab === 'url' ? 'on' : ''} onClick={() => { setTab('url'); setFile(null); setErr(''); }}>{LINK} Pegar enlace</button></div>
        <div className="ip-box">
          {tab === 'file' ? (file ? preBlock : (
            <label className={'ip-drop' + (drop ? ' on' : '')} onDragOver={(e) => { e.preventDefault(); setDrop(true); }} onDragLeave={() => setDrop(false)} onDrop={(e) => { e.preventDefault(); setDrop(false); pick(e.dataTransfer.files?.[0]); }}>
              <input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
              {UP}<b>Arrastra una imagen aquí</b><span>o <u>elige un archivo</u></span><small>JPG, PNG o WEBP · máx. 9 MB · formato horizontal</small></label>))
            : (<div className="stack" style={{ gap: 10 }}>
              <label className="f">Enlace de la imagen</label>
              <div className="row" style={{ gap: 10 }}><div className="ip-url grow">{LINK}<input className="input" placeholder="https://imagenes.ejemplo.com/tratamiento.jpg" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); preview(); } }} /></div>
                <button type="button" className="btn outline" disabled={busy || !url.trim()} onClick={preview}>{busy && !file ? 'Cargando…' : 'Previsualizar'}</button></div>
              <small className="muted">Pega la dirección directa de la imagen, no el enlace de la publicación.</small>
              {preBlock}
              <div className="ip-warn">ⓘ <span><b>¿El enlace no funciona?</b> Puedes subir el archivo desde tu equipo.</span></div>
              <small className="muted">JPG, PNG o WEBP · Formato horizontal</small></div>)}
        </div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onClose}>Cancelar</button></div>
      </div>
    </Modal>
  );
}
