'use client';
import { useEffect, useState } from 'react';
import { api, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Avatar, avatarUrl } from '@/components/Avatar';
import { PhoneText } from '@/components/Phone';
import { Err, Modal, Pill } from '@/components/ui';
import { Icon } from '@/components/Icon';

/**
 * Ficha del fisioterapeuta: foto, datos y su nota personal («su pasión por la profesión»).
 * La ve todo el personal; el propio fisioterapeuta puede editar su foto y su nota desde aquí.
 */
export function PhysioCard({ physio, onClose, onChanged }: { physio: any; onClose: () => void; onChanged?: () => void }) {
  const { user } = useAuth();
  const mine = !!user && !!physio.userId && physio.userId === user.id;
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState<string>(physio.bio ?? ''); const [file, setFile] = useState<File | null>(null); const [removePhoto, setRemovePhoto] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!file) { setPreview(null); return; } const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);

  async function save() {
    setBusy(true); setErr('');
    try {
      await api('/physiotherapists/my/profile', { method: 'PATCH', body: { bio } });
      if (file) { const fd = new FormData(); fd.append('file', file); await upload('/avatars/my/physiotherapist', fd); }
      else if (removePhoto && physio.photoAt) await api('/avatars/my/physiotherapist', { method: 'DELETE' });
      onChanged?.(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const shown = preview ?? (removePhoto ? null : avatarUrl('physiotherapists', physio.id, physio.photoAt));
  return (
    <Modal title="Ficha del fisioterapeuta" onClose={onClose}>
      <div className="pc">
        <div className="pc-top">
          <span className="avatar pc-av" style={{ width: 112, height: 112, fontSize: 38 }}>{shown ? <img src={shown} alt="" /> : physio.fullName.replace(/^Lic\.\s*/i, '').split(' ').slice(0, 2).map((x: string) => x[0]).join('').toUpperCase()}</span>
          <h2>{physio.fullName}</h2>
          <div className="pc-tags">{(physio.specialties ?? []).map((s: string) => <span key={s}>{s}</span>)}</div>
          <Pill value={physio.active ? 'ok' : 'mute'} label={physio.active ? 'Activo' : 'Inactivo'} />
        </div>
        <dl className="pc-data">
          {physio.license && <><dt>Matrícula</dt><dd>{physio.license}</dd></>}
          {physio.phone && <><dt>Teléfono</dt><dd><PhoneText value={physio.phone} /></dd></>}
          {physio.user?.email && <><dt>Usuario</dt><dd>{physio.user.email}</dd></>}
        </dl>
        {editing ? (
          <div className="stack" style={{ gap: 10 }}>
            <div className="photo-pick">
              <div className="stack" style={{ gap: 6 }}>
                <label className="btn sm">{shown ? 'Cambiar foto' : 'Subir foto'}<input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setRemovePhoto(false); } e.target.value = ''; }} /></label>
                {shown && <button type="button" className="btn sm danger" onClick={() => { setFile(null); setRemovePhoto(true); }}><Icon name="trash" size={15} /> Quitar foto</button>}
              </div>
            </div>
            <label className="f">Mi pasión por la profesión</label>
            <textarea className="input" rows={5} maxLength={800} placeholder="Cuenta, con tus palabras, qué te inspira de cuidar a las personas…" value={bio} onChange={(e) => setBio(e.target.value)} />
            <small className="muted">{bio.length}/800</small>
            <Err msg={err} />
            <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => { setEditing(false); setBio(physio.bio ?? ''); setFile(null); setRemovePhoto(false); }}>Cancelar</button><button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar'}</button></div>
          </div>
        ) : (
          <>
            <figure className="pc-note">
              <figcaption>Su pasión por la profesión</figcaption>
              {physio.bio ? <blockquote>{physio.bio}</blockquote> : <p className="muted">Aún no escribió su nota personal.</p>}
            </figure>
            {mine && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => setEditing(true)}>✎ Editar mi nota y mi foto</button></div>}
          </>
        )}
      </div>
    </Modal>
  );
}

/** Foto de perfil que, al hacer clic, abre la ficha del fisioterapeuta. */
export function PhysioAvatarButton({ physio, size = 40, onOpen, className }: { physio: any; size?: number; onOpen: (p: any) => void; className?: string }) {
  return (
    <button type="button" className={`pc-trigger ${className ?? ''}`} title={`Ver ficha de ${physio.fullName}`} aria-label={`Ver ficha de ${physio.fullName}`} onClick={(e) => { e.stopPropagation(); onOpen(physio); }}>
      <Avatar kind="physiotherapists" id={physio.id} photoAt={physio.photoAt} name={physio.fullName} size={size} />
    </button>
  );
}
