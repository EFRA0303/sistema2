'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Avatar, avatarUrl } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Err, Modal } from '@/components/ui';
import { PhoneInput } from '@/components/Phone';
import { isValidE164, normalizeLegacy } from '@/lib/phone';

/** Menú del usuario en la barra superior: información personal, cambio de contraseña y salir. */
export function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false); const [modal, setModal] = useState<'profile' | 'password' | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down); window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', down); window.removeEventListener('keydown', esc); };
  }, [open]);
  if (!user) return null;
  return (
    <>
      <div className="am" ref={box}>
        <button className="tb-user am-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Avatar kind="users" id={user.id} photoAt={user.photoAt} name={user.fullName} size={38} />
          <span className="who"><strong>{user.fullName}</strong><small>{user.role}</small></span>
          <svg className={'sel-chev' + (open ? ' sel-chev--up' : '')} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        {open && (
          <div className="am-menu" role="menu">
            <div className="am-head"><strong>{user.fullName}</strong><small>{user.email}</small></div>
            <button role="menuitem" className="am-item" onClick={() => { setOpen(false); setModal('profile'); }}><Icon name="patients" size={17} />Información personal</button>
            <div className="am-sec">Seguridad</div>
            <button role="menuitem" className="am-item" onClick={() => { setOpen(false); setModal('password'); }}><Icon name="users" size={17} />Cambiar contraseña</button>
            <div className="am-sep" />
            <button role="menuitem" className="am-item am-out" onClick={logout}><Icon name="logout" size={17} />Salir</button>
          </div>
        )}
      </div>
      {/* en un portal: la barra superior tiene backdrop-filter y recortaría el modal fijo */}
      {modal && createPortal(modal === 'profile' ? <ProfileModal onClose={() => setModal(null)} /> : <PasswordModal onClose={() => setModal(null)} />, document.body)}
    </>
  );
}

function ProfileModal({ onClose }: { onClose: () => void }) {
  const { user, refreshUser } = useAuth();
  const [name, setName] = useState(user!.fullName); const [phone, setPhone] = useState(normalizeLegacy(user!.phone ?? '') ?? '');
  const [username, setUsername] = useState(user!.username ?? '');
  const [photo, setPhoto] = useState<{ file?: File; remove?: boolean }>({}); const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { if (!photo.file) { setPreview(null); return; } const u = URL.createObjectURL(photo.file); setPreview(u); return () => URL.revokeObjectURL(u); }, [photo.file]);
  const existing = !photo.remove && user!.photoAt ? avatarUrl('users', user!.id, user!.photoAt) : null;
  const shown = preview ?? existing;
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      if (phone && !isValidE164(phone)) throw new Error('Teléfono: el número es inválido o está incompleto para el país elegido.');
      await api('/auth/me', { method: 'PATCH', body: { fullName: name, phone, username } });
      if (photo.file) { const fd = new FormData(); fd.append('file', photo.file); await upload('/avatars/my/user', fd); }
      else if (photo.remove && user!.photoAt) await api('/avatars/my/user', { method: 'DELETE' });
      await refreshUser(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Información personal" onClose={onClose}>
      <form onSubmit={save}>
        <p className="muted" style={{ marginTop: 0 }}>Actualiza tus datos personales y de contacto.</p>
        <div className="form">
          <div className="full">
            <div className="photo-pick">
              <span className="avatar" style={{ width: 72, height: 72, fontSize: 26 }}>{shown ? <img src={shown} alt="" /> : name.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase()}</span>
              <div className="stack" style={{ gap: 6 }}>
                <label className="btn sm">{shown ? 'Cambiar foto' : 'Seleccionar imagen'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setPhoto({ file: f }); e.target.value = ''; }} /></label>
                {shown && <button type="button" className="btn sm danger" onClick={() => setPhoto({ remove: true })}><Icon name="trash" size={15} /> Quitar</button>}
                <small className="muted">JPG, PNG o WEBP. Se recorta en cuadrado.</small>
              </div>
            </div>
          </div>
          <div className="full"><label className="f req">Nombre completo</label><input className="input" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><label className="f">Correo</label><input className="input" value={user!.email} disabled /><div className="small muted">Solo el administrador puede cambiarlo.</div></div>
          <div><label className="f">Nombre de usuario</label><input className="input" maxLength={30} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Opcional" /></div>
          <div className="full"><label className="f">Teléfono</label><PhoneInput value={phone} onChange={setPhone} /></div>
          <div className="full"><label className="f">Rol</label><input className="input" value={user!.role} disabled /></div>
        </div>
        <Err msg={err} />
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button></div>
      </form>
    </Modal>
  );
}

function strength(p: string) {
  let n = 0; if (p.length >= 8) n++; if (p.length >= 12) n++; if (/[a-z]/.test(p) && /[A-Z]/.test(p)) n++; if (/\d/.test(p)) n++; if (/[^A-Za-z0-9]/.test(p)) n++;
  const lvl = !p ? 0 : Math.min(4, Math.max(1, n - (p.length < 8 ? 1 : 0)));
  return { lvl, label: ['Sin evaluar', 'Débil', 'Regular', 'Buena', 'Fuerte'][lvl] };
}
function PassInput({ label, value, onChange, auto }: { label: string; value: string; onChange: (v: string) => void; auto: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="full"><label className="f req">{label}</label>
      <div className="pw-wrap"><input className="input" type={show ? 'text' : 'password'} required value={value} autoComplete={auto} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="pw-eye" aria-label={show ? 'Ocultar' : 'Mostrar'} onClick={() => setShow((s) => !s)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />{show && <path d="M4 4l16 16" />}</svg>
        </button></div></div>
  );
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const { logout } = useAuth();
  const [cur, setCur] = useState(''); const [nw, setNw] = useState(''); const [rep, setRep] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState(false);
  const st = strength(nw);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (nw.length < 8) return setErr('La nueva contraseña debe tener al menos 8 caracteres.');
    if (nw !== rep) return setErr('La confirmación no coincide con la nueva contraseña.');
    setBusy(true);
    try { await api('/auth/me/password', { method: 'POST', body: { currentPassword: cur, newPassword: nw } }); setDone(true); setTimeout(() => logout(), 1800); }
    catch (e: any) { setErr(e.message); setBusy(false); }
  }
  return (
    <Modal title="Cambiar contraseña" onClose={onClose}>
      {done ? <p className="okmsg">Contraseña actualizada. Vuelve a iniciar sesión con la nueva…</p> : (
        <form onSubmit={save}>
          <p className="muted" style={{ marginTop: 0 }}>Al finalizar tendrás que iniciar sesión nuevamente.</p>
          <div className="form">
            <PassInput label="Contraseña actual" value={cur} onChange={setCur} auto="current-password" />
            <PassInput label="Nueva contraseña" value={nw} onChange={setNw} auto="new-password" />
            <div className="full">
              <div className="pw-meter"><span>Seguridad de la contraseña</span><b className={'pw-l' + st.lvl}>{st.label}</b></div>
              <div className="pw-bars">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= st.lvl ? 'on l' + st.lvl : ''} />)}</div>
              <div className="small muted">Mínimo 8 caracteres. Mejor con mayúsculas y minúsculas, un número y un símbolo.</div>
            </div>
            <PassInput label="Confirmar nueva contraseña" value={rep} onChange={setRep} auto="new-password" />
          </div>
          <Err msg={err} />
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Cambiar contraseña'}</button></div>
        </form>
      )}
    </Modal>
  );
}
