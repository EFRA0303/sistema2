'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { API } from './api';
import { getCurrency, setCurrency } from './currency';

export type AssetKind = 'logo' | 'login-bg' | 'panel-bg';
export interface Identity {
  name: string; subtitle: string; loginEyebrow: string; tagline: string; loginTitle: string; shortDescription: string | null;
  hasLogo: boolean; hasLoginBg: boolean; hasPanelBg: boolean; assetsVersion: number; currency: string;
}
export const DEFAULT_IDENTITY: Identity = {
  name: 'SPA', subtitle: 'Gestión integral', loginEyebrow: 'Tu bienestar, nuestra pasión',
  tagline: 'Cuidar de cada paciente,\ncomienza con una mejor organización.', loginTitle: 'Ingresa a tu espacio', shortDescription: null,
  hasLogo: false, hasLoginBg: false, hasPanelBg: false, assetsVersion: 1, currency: 'BOB',
};

/** URL pública de una imagen de la empresa (el parámetro v evita ver la imagen anterior en caché) */
export const assetUrl = (kind: AssetKind, version: number) => `${API}/company/asset/${kind}?v=${version}`;

interface Ctx { identity: Identity; ready: boolean; refresh: () => Promise<void>; asset: (k: AssetKind) => string | undefined }
const CompanyCtx = createContext<Ctx>({ identity: DEFAULT_IDENTITY, ready: false, refresh: async () => {}, asset: () => undefined });
export const useCompany = () => useContext(CompanyCtx);

export function CompanyProvider({ children }: { children: React.ReactNode }) {
  const [identity, setIdentity] = useState<Identity | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(API + '/company/public', { cache: 'no-store' });
      if (!res.ok) throw new Error();
      const j = await res.json();
      setCurrency(j.currency);
      setIdentity({ ...DEFAULT_IDENTITY, ...j });
    } catch { setIdentity((cur) => cur ?? DEFAULT_IDENTITY); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const id = identity ?? { ...DEFAULT_IDENTITY, currency: getCurrency() };
  useEffect(() => { if (identity) document.title = `${identity.name} · Gestión de Pacientes`; }, [identity]);
  // Favicon: el logo de la empresa (si no hay logo, se queda el icono por defecto)
  useEffect(() => {
    if (!identity?.hasLogo) return;
    const href = assetUrl('logo', identity.assetsVersion);
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"][data-company]');
    if (!link) { document.querySelectorAll('link[rel~="icon"]').forEach((l) => l.remove()); link = document.createElement('link'); link.rel = 'icon'; link.type = 'image/webp'; link.setAttribute('data-company', '1'); document.head.appendChild(link); }
    link.href = href;
  }, [identity]);
  const asset = useCallback((k: AssetKind) => {
    const has = k === 'logo' ? id.hasLogo : k === 'login-bg' ? id.hasLoginBg : id.hasPanelBg;
    return has ? assetUrl(k, id.assetsVersion) : undefined;
  }, [id]);

  return <CompanyCtx.Provider value={{ identity: id, ready: identity !== null, refresh, asset }}>{children}</CompanyCtx.Provider>;
}
