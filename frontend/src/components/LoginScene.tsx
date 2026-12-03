import type { CSSProperties, ReactNode } from 'react';
import type { Identity } from '@/lib/company';

/** Eslogan: lo que va después de la primera coma se resalta con el color de la marca. */
function splitTagline(t: string) {
  const i = t.indexOf(',');
  return i < 0 ? { lead: t, accent: '' } : { lead: t.slice(0, i + 1).trim(), accent: t.slice(i + 1).trim() };
}
/** Título: las dos últimas palabras se resaltan (si hay 3 o más; si no, solo la última). */
function splitTitle(t: string) {
  const w = t.trim().split(/\s+/);
  if (w.length < 3) return { lead: w.slice(0, -1).join(' '), accent: w.at(-1) ?? t };
  return { lead: w.slice(0, -2).join(' '), accent: w.slice(-2).join(' ') };
}

export function BrandMark({ name, subtitle, logoSrc, inverse }: { name: string; subtitle: string; logoSrc?: string; inverse?: boolean }) {
  return (
    <div className={'lg-brand' + (inverse ? ' lg-brand--inv' : '')}>
      {logoSrc
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={logoSrc} alt="" className="lg-brand-logo" />
        : <span className="lg-brand-initials">{name.slice(0, 2).toUpperCase()}</span>}
      <div><strong>{name}</strong><small>{subtitle.toUpperCase()}</small></div>
    </div>
  );
}

/**
 * Pantalla de acceso. La usa el login real (children = formulario) y la vista previa
 * del administrador (children = formulario de muestra), así ambas siempre se ven igual.
 */
export function LoginScene({ identity, logoSrc, heroSrc, panelSrc, preview, children }: {
  identity: Identity; logoSrc?: string; heroSrc?: string; panelSrc?: string; preview?: boolean; children: ReactNode;
}) {
  const t = splitTagline(identity.tagline);
  const title = splitTitle(identity.loginTitle);
  const heroStyle = heroSrc ? ({ '--lg-hero-img': `url("${heroSrc}")` } as CSSProperties) : undefined;
  const panelStyle = panelSrc ? ({ '--lg-panel-img': `url("${panelSrc}")` } as CSSProperties) : undefined;
  return (
    <main className={'lg-shell' + (preview ? ' lg-shell--preview' : '')}>
      <section className={'lg-hero' + (heroSrc ? ' lg-hero--img' : '')} style={heroStyle}>
        <div className="lg-hero-content">
          <BrandMark inverse name={identity.name} subtitle={identity.subtitle} logoSrc={logoSrc} />
          <div className="lg-message">
            <span className="lg-eyebrow">{identity.loginEyebrow}</span>
            <h1><span>{t.lead}</span>{t.accent && <em>{t.accent}</em>}</h1>
            {identity.shortDescription && <p>{identity.shortDescription}</p>}
          </div>
        </div>
      </section>

      <section className={'lg-panel' + (panelSrc ? ' lg-panel--img' : '')} style={panelStyle}>
        <span className="lg-leaf lg-leaf--top" aria-hidden="true" /><span className="lg-leaf lg-leaf--bottom" aria-hidden="true" />
        <div className="lg-mobile-brand"><BrandMark name={identity.name} subtitle={identity.subtitle} logoSrc={logoSrc} /></div>
        <div className="lg-card">
          <div className="lg-heading">
            {logoSrc && (
              <span className="lg-card-logo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoSrc} alt="" />
              </span>
            )}
            <span className="lg-pill"><i /> Bienvenido de vuelta</span>
            <h2>{title.lead} <em>{title.accent}</em></h2>
            <span className="lg-sub">{identity.subtitle}</span>
            <p>Usa tus credenciales para continuar en <strong>{identity.name}</strong>.</p>
          </div>
          {children}
          <div className="lg-divider" aria-hidden="true"><span>✦</span></div>
          <div className="lg-security"><span aria-hidden="true">✓</span><p>Conexión segura. Tus credenciales se procesan de forma protegida.</p></div>
        </div>
      </section>
    </main>
  );
}
