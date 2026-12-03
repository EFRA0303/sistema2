'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

type Step = 'ident' | 'code' | 'newpass' | 'done';
const COOLDOWN = 60;

const Eye = ({ off }: { off?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />{off && <path d="M3 3l18 18" />}
  </svg>
);

/** Recuperación de contraseña en 3 pasos: identificar → código de 6 dígitos (correo) → nueva contraseña. */
export function ForgotPassword({ open, initialIdentifier, onClose, onDone }: {
  open: boolean; initialIdentifier: string; onClose: () => void; onDone: (identifier: string) => void;
}) {
  const [step, setStep] = useState<Step>('ident');
  const [ident, setIdent] = useState('');
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [wait, setWait] = useState(0);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setStep('ident'); setIdent(initialIdentifier); setCode(''); setToken(''); setPw(''); setPw2(''); setShow(false); setError(''); setInfo(''); setWait(0);
  }, [open, initialIdentifier]);
  useEffect(() => { if (open) setTimeout(() => first.current?.focus(), 60); }, [open, step]);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);

  if (!open) return null;

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError('');
    try { await fn(); } catch (e: any) { setError(e.message || 'Ocurrió un error. Inténtalo de nuevo.'); } finally { setBusy(false); }
  }
  const sendCode = (resend = false) => run(async () => {
    const r = await api('/auth/forgot-password', { method: 'POST', body: { identifier: ident.trim() } });
    setInfo(r.message); setWait(COOLDOWN); setCode('');
    if (!resend) setStep('code');
  });
  const verify = () => run(async () => {
    const r = await api('/auth/verify-reset-code', { method: 'POST', body: { identifier: ident.trim(), code } });
    setToken(r.resetToken); setStep('newpass'); setInfo('');
  });
  const reset = () => run(async () => {
    if (pw.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres');
    if (pw !== pw2) throw new Error('Las contraseñas no coinciden');
    await api('/auth/reset-password', { method: 'POST', body: { resetToken: token, newPassword: pw } });
    setStep('done');
  });

  const titles: Record<Step, [string, string]> = {
    ident: ['Recupera tu contraseña', 'Escribe tu correo o nombre de usuario y te enviaremos un código de 6 dígitos al correo registrado.'],
    code: ['Revisa tu correo', 'Ingresa el código de 6 dígitos que te enviamos. Vence en 10 minutos.'],
    newpass: ['Crea tu nueva contraseña', 'Usa al menos 8 caracteres. Después podrás iniciar sesión con ella.'],
    done: ['¡Contraseña actualizada!', 'Ya puedes iniciar sesión con tu nueva contraseña.'],
  };
  const strong = pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);

  return (
    <div className="fp-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="fp-dialog" role="dialog" aria-modal="true" aria-labelledby="fp-title">
        <button type="button" className="fp-close" onClick={onClose} aria-label="Cerrar">×</button>
        <div className="fp-icon" aria-hidden="true">
          {step === 'done'
            ? <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
            : <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>}
        </div>
        <h2 id="fp-title">{titles[step][0]}</h2>
        <p className="fp-lead">{titles[step][1]}</p>

        {step === 'ident' && (
          <form onSubmit={(e) => { e.preventDefault(); sendCode(); }}>
            <label htmlFor="fp-ident">Correo o nombre de usuario</label>
            <input ref={first} id="fp-ident" className="fp-input" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="tu@correo.com o tu usuario" value={ident} onChange={(e) => setIdent(e.target.value)} required disabled={busy} />
            {error && <div className="fp-alert" role="alert">{error}</div>}
            <div className="fp-actions">
              <button type="button" className="fp-btn fp-btn--ghost" onClick={onClose}>Cancelar</button>
              <button className="fp-btn" disabled={busy || !ident.trim()}>{busy ? 'Enviando…' : 'Enviar código'}</button>
            </div>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={(e) => { e.preventDefault(); verify(); }}>
            {info && <div className="fp-note">{info}</div>}
            <label htmlFor="fp-code">Código de 6 dígitos</label>
            <input ref={first} id="fp-code" className="fp-input fp-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required disabled={busy} />
            {error && <div className="fp-alert" role="alert">{error}</div>}
            <div className="fp-actions">
              <button type="button" className="fp-btn fp-btn--ghost" disabled={busy || wait > 0} onClick={() => sendCode(true)}>{wait > 0 ? `Reenviar en ${wait}s` : 'Reenviar código'}</button>
              <button className="fp-btn" disabled={busy || code.length !== 6}>{busy ? 'Verificando…' : 'Verificar código'}</button>
            </div>
            <button type="button" className="fp-link" onClick={() => { setStep('ident'); setError(''); }}>Usar otra cuenta</button>
          </form>
        )}

        {step === 'newpass' && (
          <form onSubmit={(e) => { e.preventDefault(); reset(); }}>
            <label htmlFor="fp-pw">Nueva contraseña</label>
            <div className="fp-pass">
              <input ref={first} id="fp-pw" className="fp-input" type={show ? 'text' : 'password'} autoComplete="new-password" placeholder="Mínimo 8 caracteres" value={pw} onChange={(e) => setPw(e.target.value)} required disabled={busy} />
              <button type="button" className="fp-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}><Eye off={show} /></button>
            </div>
            <p className={'fp-hint' + (strong ? ' fp-hint--ok' : '')}>{strong ? '✓ Contraseña segura' : 'Recomendado: 8+ caracteres con letras y números'}</p>
            <label htmlFor="fp-pw2">Confirmar contraseña</label>
            <input id="fp-pw2" className="fp-input" type={show ? 'text' : 'password'} autoComplete="new-password" placeholder="Repite la contraseña" value={pw2} onChange={(e) => setPw2(e.target.value)} required disabled={busy} />
            {error && <div className="fp-alert" role="alert">{error}</div>}
            <div className="fp-actions">
              <button type="button" className="fp-btn fp-btn--ghost" onClick={onClose}>Cancelar</button>
              <button className="fp-btn" disabled={busy || !pw || !pw2}>{busy ? 'Guardando…' : 'Cambiar contraseña'}</button>
            </div>
          </form>
        )}

        {step === 'done' && (
          <div className="fp-actions fp-actions--one">
            <button className="fp-btn" onClick={() => onDone(ident.trim())}>Volver a iniciar sesión</button>
          </div>
        )}
      </div>
    </div>
  );
}
