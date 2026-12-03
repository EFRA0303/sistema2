'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Los horarios de atención ahora se configuran dentro de Empresa; esta dirección solo redirige. */
export default function BusinessHoursRedirect() {
  const r = useRouter();
  useEffect(() => { r.replace('/company?tab=horarios'); }, [r]);
  return <div className="empty">Abriendo Empresa…</div>;
}
