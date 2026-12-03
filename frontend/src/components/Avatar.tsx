'use client';
import { useEffect, useState } from 'react';
import { API } from '@/lib/api';

export type AvatarKind = 'patients' | 'physiotherapists' | 'users' | 'products' | 'packages' | 'promotions' | 'treatments';
const initials = (n: string) => (n || '?').replace(/^(Lic|Dr|Dra)\.?\s+/i, '').split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
export const avatarUrl = (kind: AvatarKind, id: string, photoAt?: string | null) => (photoAt ? `${API}/avatars/${kind}/${id}?v=${new Date(photoAt).getTime()}` : null);

/** Foto de perfil circular (o iniciales si no tiene). */
export function Avatar({ kind, id, photoAt, name, size = 36 }: { kind: AvatarKind; id: string; photoAt?: string | null; name: string; size?: number }) {
  const src = avatarUrl(kind, id, photoAt);
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [src]);
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.max(11, size * 0.38) }} aria-hidden="true">
      {src && !broken ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} /> : initials(name)}
    </span>
  );
}
