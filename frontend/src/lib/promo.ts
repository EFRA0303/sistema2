import { money, todayStr } from '@/lib/format';

export type PromoState = 'active' | 'scheduled' | 'expired' | 'inactive';
export const PROMO_STATE: Record<PromoState, { label: string; pill: string }> = {
  active: { label: 'Activa', pill: 'ok' }, scheduled: { label: 'Programada', pill: 'info' }, expired: { label: 'Vencida', pill: 'mute' }, inactive: { label: 'Inactiva', pill: 'mute' },
};
export const PROMO_TYPE: Record<string, string> = { percent: 'Descuento porcentual', amount: 'Monto fijo de descuento', two_for_one: '2x1 en sesiones' };

/** Estado según fechas: Inactiva (apagada a mano) · Programada (aún no empieza) · Vencida (ya terminó) · Activa. */
export function promoState(p: any, day = todayStr()): PromoState {
  if (!p.active) return 'inactive';
  if (p.startsOn && p.startsOn > day) return 'scheduled';
  if (p.endsOn && p.endsOn < day) return 'expired';
  return 'active';
}
/** Etiqueta corta: «20%», «Bs. 50», «2x1». */
export function promoBadge(p: any): string {
  if (p.badge) return String(p.badge).replace(/^-/, '');
  if (p.promoType === 'two_for_one') return '2x1';
  if (p.promoType === 'amount') return money(p.promoValue).replace(/,00$/, '');
  return `${Number(p.promoValue || p.discountPercent || 0)}%`;
}

export interface PromoCtx { kind: 'treatment' | 'package' | 'custom'; treatmentId?: string; packageId?: string; base: number; unitPrice?: number; sessions?: number }

/** Por qué la promoción NO aplica a esta compra (null = sí aplica). Mismas reglas que el servidor. */
export function promoWhyNot(p: any, c: PromoCtx): string | null {
  const st = promoState(p); if (st !== 'active') return `La promoción está ${PROMO_STATE[st].label.toLowerCase()}`;
  const tIds: string[] = p.treatmentIds ?? [], pIds: string[] = p.packageIds ?? [];
  if (c.kind === 'treatment') {
    if (!p.appliesTreatments) return 'No aplica a tratamientos sueltos';
    if (tIds.length && c.treatmentId && !tIds.includes(c.treatmentId)) return 'No aplica a este tratamiento';
  } else {
    if (!p.appliesPackages) return 'No aplica a paquetes';
    if (pIds.length && (c.kind === 'custom' || (c.packageId && !pIds.includes(c.packageId)))) return 'Solo aplica a paquetes seleccionados';
  }
  if (p.promoType === 'two_for_one' && (Number(c.sessions) || 1) < 2) return 'El 2x1 necesita al menos 2 sesiones';
  return null;
}
export function promoDiscount(p: any, c: PromoCtx): number {
  if (!p || promoWhyNot(p, c)) return 0;
  if (p.promoType === 'two_for_one') return Math.floor((Number(c.sessions) || 1) / 2) * (Number(c.unitPrice) || 0);
  if (p.promoType === 'amount') return Math.min(Number(p.promoValue) || 0, c.base);
  return (c.base * (Number(p.promoValue) || Number(p.discountPercent) || 0)) / 100;
}
