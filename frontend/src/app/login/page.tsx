'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { await login(email, password); router.replace('/dashboard'); }
    catch (err: any) { setError(err.message || 'No se pudo iniciar sesión'); }
    finally { setBusy(false); }
  }
  return (
    <div className="login-wrap">
      <div className="login-art">
        <h1>Cada paciente, un proceso. Una historia completa.</h1>
        <p>Expediente digital, valoraciones, medidas, fotografías y sesiones: todo el recorrido del paciente en un solo lugar.</p>
      </div>
      <div className="login-form">
        <form onSubmit={submit} className="stack">
          <div><h2>Ingresar al sistema</h2><p className="muted" style={{ margin: '4px 0 0' }}>Gestión integral de pacientes · SPA</p></div>
          <div><label className="f">Correo</label><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></div>
          <div><label className="f">Contraseña</label><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          {error && <div className="err">{error}</div>}
          <button className="btn primary" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar'}</button>
        </form>
      </div>
    </div>
  );
}
