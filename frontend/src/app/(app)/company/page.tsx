'use client';
import { Icon } from '@/components/Icon';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { assetUrl, useCompany, type AssetKind, type Identity } from '@/lib/company';
import { LoginScene } from '@/components/LoginScene';
import { Err } from '@/components/ui';
import { PhoneInput } from '@/components/Phone';
import { formatMoney } from '@/lib/currency';
import { CurrencySelect } from '@/components/CurrencySelect';
import { isValidE164, normalizeLegacy } from '@/lib/phone';
import { BusinessHoursForm } from '@/components/BusinessHoursForm';
import { resetWhatsAppCache } from '@/components/WhatsAppButton';

const LIMITS: Record<AssetKind, number> = { logo: 5, 'login-bg': 8, 'panel-bg': 8 };
const TEXT_FIELDS = ['name', 'subtitle', 'loginEyebrow', 'tagline', 'loginTitle', 'shortDescription', 'legalName', 'taxId', 'activity', 'phone1', 'phone2', 'email', 'address', 'website', 'currency', 'whatsapp', 'countryCode', 'whatsappTemplate', 'reminderTemplate'] as const;
type Form = Record<(typeof TEXT_FIELDS)[number], string>;

/** Escala el login real (1280×720) para mostrarlo como miniatura dentro de la tarjeta. */
function ScaledPreview({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [s, setS] = useState(0.5);
  useEffect(() => {
    const el = ref.current!;
    const f = () => setS(el.clientWidth / 1280);
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect();
  }, []);
  return <div ref={ref} className="lg-pv" style={{ height: 720 * s }}><div className="lg-pv-inner" style={{ transform: `scale(${s})` }}>{children}</div></div>;
}

function FakeForm() {
  return (
    <div className="lg-form" aria-hidden="true">
      <div className="lg-group"><label>Correo o nombre de usuario</label><div className="lg-control"><input placeholder="tu@correo.com o tu usuario" readOnly tabIndex={-1} /></div></div>
      <div className="lg-group"><label>Contraseña</label><div className="lg-control"><input placeholder="Ingresa tu contraseña" readOnly tabIndex={-1} /></div></div>
      <div className="lg-submit">Iniciar sesión <span>→</span></div>
    </div>
  );
}

export default function CompanyPage() {
  const { can } = useAuth();
  const { refresh } = useCompany();
  const canEdit = can('company', 'edit');
  const [f, setF] = useState<Form | null>(null);
  const [flags, setFlags] = useState({ hasLogo: false, hasLoginBg: false, hasPanelBg: false, assetsVersion: 1 });
  const [files, setFiles] = useState<Partial<Record<AssetKind, File>>>({});
  const [previews, setPreviews] = useState<Partial<Record<AssetKind, string>>>({});
  const [removed, setRemoved] = useState<Partial<Record<AssetKind, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');

  function load(c: any) {
    setF(Object.fromEntries(TEXT_FIELDS.map((k) => [k, k === 'phone1' || k === 'phone2' || k === 'whatsapp' ? normalizeLegacy(c[k]) : (c[k] ?? '')])) as Form);
    setFlags({ hasLogo: c.hasLogo, hasLoginBg: c.hasLoginBg, hasPanelBg: c.hasPanelBg, assetsVersion: c.assetsVersion });
  }
  useEffect(() => { api('/company').then(load).catch((e) => setErr(e.message)); }, []);
  useEffect(() => () => Object.values(previews).forEach((u) => u && URL.revokeObjectURL(u)), []); // eslint-disable-line

  const has = (k: AssetKind) => (k === 'logo' ? flags.hasLogo : k === 'login-bg' ? flags.hasLoginBg : flags.hasPanelBg);
  const src = (k: AssetKind) => previews[k] || (has(k) && !removed[k] ? assetUrl(k, flags.assetsVersion) : undefined);

  const identity: Identity = useMemo(() => ({
    name: f?.name || 'SPA', subtitle: f?.subtitle || 'Gestión integral', loginEyebrow: f?.loginEyebrow || 'Tu bienestar, nuestra pasión',
    tagline: f?.tagline || 'Cuidar de cada paciente,\ncomienza con una mejor organización.', loginTitle: f?.loginTitle || 'Ingresa a tu espacio',
    shortDescription: f?.shortDescription || null, hasLogo: false, hasLoginBg: false, hasPanelBg: false, assetsVersion: 1, currency: f?.currency || 'BOB',
  }), [f]);

  const [tab, setTab] = useState<'datos' | 'horarios'>('datos');
  useEffect(() => { if (new URLSearchParams(window.location.search).get('tab') === 'horarios') setTab('horarios'); }, []);
  const pickTab = (t: 'datos' | 'horarios') => { setTab(t); window.history.replaceState(null, '', t === 'horarios' ? '/company?tab=horarios' : '/company'); };

  if (!can('company')) return <div className="empty">Su rol no tiene acceso a esta sección.</div>;
  if (!f) return <div className="empty">{err || 'Cargando…'}</div>;
  const set = (k: keyof Form, v: string) => setF({ ...f, [k]: v });

  function pick(k: AssetKind, file?: File) {
    setErr('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setErr('Use una imagen JPG, PNG o WEBP.');
    if (file.size > LIMITS[k] * 1024 * 1024) return setErr(`La imagen supera el máximo de ${LIMITS[k]} MB.`);
    if (previews[k]) URL.revokeObjectURL(previews[k]!);
    setFiles((x) => ({ ...x, [k]: file })); setPreviews((x) => ({ ...x, [k]: URL.createObjectURL(file) })); setRemoved((x) => ({ ...x, [k]: false }));
  }
  function drop(k: AssetKind) {
    if (previews[k]) URL.revokeObjectURL(previews[k]!);
    setFiles((x) => { const n = { ...x }; delete n[k]; return n; }); setPreviews((x) => { const n = { ...x }; delete n[k]; return n; });
    if (has(k)) setRemoved((x) => ({ ...x, [k]: true }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(''); setMsg('');
    try {
      for (const [k, label] of [['phone1', 'Teléfono principal'], ['phone2', 'Teléfono alternativo'], ['whatsapp', 'WhatsApp de la empresa']] as const)
        if (f && f[k] && !isValidE164(f[k])) throw new Error(`${label}: el número es inválido o está incompleto para el país elegido.`);
      let c = await api('/company', { method: 'PUT', body: f });
      for (const k of Object.keys(files) as AssetKind[]) {
        const fd = new FormData(); fd.append('file', files[k]!); c = await upload(`/company/upload/${k}`, fd);
      }
      for (const k of Object.keys(removed) as AssetKind[]) if (removed[k] && !files[k]) c = await api(`/company/asset/${k}`, { method: 'DELETE' });
      Object.values(previews).forEach((u) => u && URL.revokeObjectURL(u));
      setFiles({}); setPreviews({}); setRemoved({}); load(c); resetWhatsAppCache(); await refresh();
      setMsg('Cambios guardados. El login y el menú ya muestran la nueva identidad.');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const input = (k: keyof Form, label: string, o: { max?: number; ph?: string; type?: string; full?: boolean } = {}) => (
    <div className={o.full ? 'full' : ''}>
      <label className="f">{label}</label>
      <input className="input" type={o.type || 'text'} value={f[k]} maxLength={o.max} placeholder={o.ph} disabled={!canEdit} onChange={(e) => set(k, e.target.value)} />
    </div>
  );
  const phone = (k: keyof Form, label: string) => (
    <div>
      <label className="f">{label}</label>
      <PhoneInput value={f[k]} disabled={!canEdit} onChange={(v) => set(k, v)} />
    </div>
  );
  const picker = (k: AssetKind, label: string) => (
    <div className="lg-pick">
      <div className={'lg-thumb' + (k === 'logo' ? ' lg-thumb--logo' : '')}>
        {src(k)
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={src(k)} alt="" />
          : <span className="muted small">Sin imagen</span>}
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <b>{label}</b>
        {canEdit && (
          <div className="row wrap">
            <label className="btn sm">{src(k) ? 'Cambiar' : 'Seleccionar'}
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { pick(k, e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            {src(k) && <button type="button" className="btn sm danger" title="Quitar" aria-label="Quitar" onClick={() => drop(k)}><Icon name="trash" size={16} /></button>}
          </div>
        )}
        <span className="muted small">JPG, PNG o WEBP · máx. {LIMITS[k]} MB</span>
      </div>
    </div>
  );

  const tabs = (
    <div className="tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'datos'} className={tab === 'datos' ? 'on' : ''} onClick={() => pickTab('datos')}>Datos de la empresa</button>
      <button type="button" role="tab" aria-selected={tab === 'horarios'} className={tab === 'horarios' ? 'on' : ''} onClick={() => pickTab('horarios')}>Horarios de atención</button>
    </div>
  );
  if (tab === 'horarios') return (
    <div className="stack">
      <div className="page-head"><div><h1>Empresa</h1><p>Horario de apertura del spa: semanal, cambios por fecha y feriados. Las citas no se pueden agendar fuera de estos horarios.</p></div></div>
      {tabs}
      <BusinessHoursForm />
    </div>
  );
  return (
    <form onSubmit={save} className="stack">
      <div className="page-head">
        <div><h1>Empresa</h1><p>Identidad del negocio y personalización de la pantalla de acceso.</p></div>
        {canEdit && <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>}
      </div>
      {tabs}
      <Err msg={err} />{msg && <div className="okmsg">{msg}</div>}

      <div className="card">
        <h3>Datos de la empresa</h3>
        <div className="form">
          {input('name', 'Nombre comercial', { max: 150 })}
          {input('subtitle', 'Subtítulo (menú y login)', { max: 40, ph: 'Ej. Gestión integral' })}
          {input('legalName', 'Razón social', { max: 150 })}
          {input('taxId', 'NIT', { max: 30 })}
          {input('activity', 'Actividad económica', { max: 180 })}
          <div>
            <label className="f">Moneda del sistema</label>
            <CurrencySelect value={f.currency || 'BOB'} disabled={!canEdit} onChange={(c) => set('currency', c)} />
            <span className="muted small">Así se verán los importes: <b>{formatMoney(150, f.currency || 'BOB')}</b> · <b>{formatMoney(250.5, f.currency || 'BOB')}</b>. Cambiar la moneda no convierte los montos ya registrados: solo cambia el símbolo y el formato.</span>
          </div>
          {phone('phone1', 'Teléfono principal')}
          {phone('phone2', 'Teléfono alternativo')}
          {input('email', 'Correo', { max: 150, type: 'email' })}
          {input('website', 'Sitio web', { max: 200 })}
          {input('address', 'Dirección', { max: 255, full: true })}
        </div>
      </div>

      <div className="card">
        <h3>Personalización del login</h3>
        <p className="muted" style={{ margin: '-4px 0 12px' }}>Los textos se ven al instante en la vista previa de abajo.</p>
        <div className="form">
          <div className="full">
            <label className="f">Eslogan principal</label>
            <textarea className="input" rows={3} maxLength={180} value={f.tagline} disabled={!canEdit} onChange={(e) => set('tagline', e.target.value)} placeholder={'Ej.\nCuida de ti,\npor dentro y por fuera.'} />
            <span className="muted small">Cada línea se ve en un renglón aparte. Lo que sigue a la primera coma se resalta con el color de la marca.</span>
          </div>
          {input('loginEyebrow', 'Texto superior del login', { max: 60, ph: 'Ej. Tu bienestar, nuestra pasión' })}
          {input('loginTitle', 'Título destacado de la tarjeta', { max: 80, ph: 'Ej. Ingresa a tu espacio' })}
          <div className="full">
            <label className="f">Descripción corta</label>
            <textarea className="input" rows={2} maxLength={320} value={f.shortDescription} disabled={!canEdit} onChange={(e) => set('shortDescription', e.target.value)} placeholder="Describe brevemente la experiencia de tu empresa." />
          </div>
        </div>

        <h3 style={{ marginTop: 18 }}>Imágenes</h3>
        <div className="grid g3">
          {picker('logo', 'Logo')}
          {picker('login-bg', 'Portada (lado izquierdo)')}
          {picker('panel-bg', 'Fondo del panel (lado derecho)')}
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>Las imágenes se convierten automáticamente a WEBP al guardar, para que el login cargue rápido. Para la portada use una imagen horizontal de al menos 1600 px.</p>
      </div>

      <div className="card">
        <h3>Vista previa del login</h3>
        <ScaledPreview>
          <LoginScene preview identity={identity} logoSrc={src('logo')} heroSrc={src('login-bg')} panelSrc={src('panel-bg')}><FakeForm /></LoginScene>
        </ScaledPreview>
      </div>
    </form>
  );
}
