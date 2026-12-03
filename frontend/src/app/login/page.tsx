'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useCompany } from '@/lib/company';
import { LoginScene } from '@/components/LoginScene';
import { ForgotPassword } from '@/components/ForgotPassword';

const Eye = ({ off }: { off?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />{off && <path d="M3 3l18 18" />}
  </svg>
);

export default function LoginPage() {
  const { login } = useAuth();
  const { identity, ready, asset } = useCompany();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { await login(email, password); router.replace('/dashboard'); }
    catch (err: any) { setError(err.message || 'No se pudo iniciar sesión'); }
    finally { setBusy(false); }
  }

  return (
    <div className={'lg-fade' + (ready ? ' lg-fade--on' : '')}>
      <LoginScene identity={identity} logoSrc={asset('logo')} heroSrc={asset('login-bg')} panelSrc={asset('panel-bg')}>
        <form onSubmit={submit} className="lg-form">
          <div className="lg-group">
            <label htmlFor="lg-email">Correo o nombre de usuario</label>
            <div className="lg-control">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></svg>
              <input id="lg-email" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="tu@correo.com o tu usuario" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus disabled={busy} />
            </div>
          </div>
          <div className="lg-group">
            <div className="lg-label-row">
              <label htmlFor="lg-pass">Contraseña</label>
              <button type="button" className="lg-forgot" onClick={() => setForgot(true)}>¿Olvidaste tu contraseña?</button>
            </div>
            <div className="lg-control">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>
              <input id="lg-pass" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Ingresa tu contraseña" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={busy} />
              <button type="button" className="lg-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}><Eye off={show} /></button>
            </div>
          </div>
          {error && <div className="lg-alert" role="alert"><span aria-hidden="true">!</span><p>{error}</p></div>}
          <button className="lg-submit" disabled={busy}>{busy ? <><span className="lg-spin" aria-hidden="true" /> Verificando…</> : <>Iniciar sesión <span aria-hidden="true">→</span></>}</button>
        </form>
      </LoginScene>
      <ForgotPassword open={forgot} initialIdentifier={email} onClose={() => setForgot(false)}
        onDone={(id) => { setForgot(false); if (id) setEmail(id); setPassword(''); setError(''); }} />
    </div>
  );
}
