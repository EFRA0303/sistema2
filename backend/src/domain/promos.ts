import { BadRequestException } from '@nestjs/common';
import { Promotion } from '../entities';

export const PROMO_TYPES = ['percent', 'amount', 'two_for_one'];
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Etiqueta corta de la promoción: «20%», «Bs 50», «2x1». */
export function promoBadge(p: Promotion, symbol = 'Bs.') {
  if (p.promoType === 'two_for_one') return '2x1';
  if (p.promoType === 'amount') return `-${symbol} ${Number(p.promoValue)}`;
  return `-${Number(p.promoValue || p.discountPercent)}%`;
}

export function promoLive(p: Promotion | null, day: string): p is Promotion {
  return !!p && p.active && !(p.startsOn && p.startsOn > day) && !(p.endsOn && p.endsOn < day);
}

export interface PromoContext {
  /** treatment = sesiones sueltas · package = paquete predefinido · custom = paquete personalizado */
  kind: 'treatment' | 'package' | 'custom';
  treatmentId?: string; packageId?: string;
  base: number; unitPrice?: number; sessions?: number;
}

/** Valida que la promoción aplique a la compra y devuelve el descuento. Lanza un error explicando por qué no aplica. */
export function promoDiscount(p: Promotion | null, day: string, c: PromoContext): number {
  if (!promoLive(p, day)) throw new BadRequestException('La promoción no está vigente');
  const tIds = p.treatmentIds ?? [], pIds = p.packageIds ?? [];
  if (c.kind === 'treatment') {
    if (!p.appliesTreatments) throw new BadRequestException(`La promoción «${p.name}» no aplica a tratamientos sueltos`);
    if (tIds.length && !tIds.includes(c.treatmentId!)) throw new BadRequestException(`La promoción «${p.name}» no aplica a este tratamiento`);
  } else {
    if (!p.appliesPackages) throw new BadRequestException(`La promoción «${p.name}» no aplica a paquetes`);
    if (pIds.length && (c.kind === 'custom' || !pIds.includes(c.packageId!))) throw new BadRequestException(`La promoción «${p.name}» solo aplica a paquetes seleccionados`);
  }
  if (p.promoType === 'two_for_one') {
    if (c.kind !== 'treatment') throw new BadRequestException('El 2x1 solo aplica a sesiones de un tratamiento');
    const n = Number(c.sessions) || 1;
    if (n < 2) throw new BadRequestException('El 2x1 necesita al menos 2 sesiones (paga 1 y recibe otra)');
    return r2(Math.floor(n / 2) * Number(c.unitPrice || 0));
  }
  if (p.promoType === 'amount') return r2(Math.min(Number(p.promoValue) || 0, c.base));
  return r2((c.base * (Number(p.promoValue) || Number(p.discountPercent) || 0)) / 100);
}

/** Limpia y valida los datos de una promoción antes de guardarla. `cur` = registro actual al editar. */
export function cleanPromo(b: any, cur?: Promotion) {
  delete b.photoAt; delete b.photoFile;
  const has = (k: string) => k in b;
  const type = has('promoType') ? b.promoType : cur?.promoType ?? 'percent';
  if (!PROMO_TYPES.includes(type)) throw new BadRequestException('Tipo de promoción no válido');
  if (has('name') && !String(b.name || '').trim()) throw new BadRequestException('El nombre de la promoción es obligatorio');
  // compatibilidad: quien solo envía discountPercent crea una promoción porcentual
  if (!has('promoValue') && has('discountPercent')) b.promoValue = b.discountPercent;
  if (has('promoType') || has('promoValue') || !cur) {
    let v = Number(has('promoValue') ? b.promoValue : cur?.promoValue ?? 0);
    if (type === 'two_for_one') v = 0;
    else if (!Number.isFinite(v) || v <= 0) throw new BadRequestException(type === 'percent' ? 'Indique el porcentaje de descuento' : 'Indique el monto de descuento');
    else if (type === 'percent' && v > 100) throw new BadRequestException('El porcentaje no puede ser mayor a 100');
    b.promoType = type; b.promoValue = r2(v); b.discountPercent = type === 'percent' ? r2(v) : 0;
  }
  for (const k of ['treatmentIds', 'packageIds']) if (has(k)) b[k] = [...new Set((Array.isArray(b[k]) ? b[k] : []).filter((x: any) => typeof x === 'string' && x))];
  for (const k of ['startsOn', 'endsOn']) if (has(k) && !b[k]) b[k] = null;
  const from = has('startsOn') ? b.startsOn : cur?.startsOn, to = has('endsOn') ? b.endsOn : cur?.endsOn;
  if (from && to && to < from) throw new BadRequestException('La fecha de finalización no puede ser anterior a la de inicio');
  let aT = has('appliesTreatments') ? !!b.appliesTreatments : cur?.appliesTreatments ?? true;
  let aP = has('appliesPackages') ? !!b.appliesPackages : cur?.appliesPackages ?? true;
  if (type === 'two_for_one') { aT = true; aP = false; b.packageIds = []; }
  if (!aT && !aP) throw new BadRequestException('Elija a qué aplica la promoción: tratamientos, paquetes o ambos');
  if (has('appliesTreatments') || has('appliesPackages') || has('promoType') || !cur) { b.appliesTreatments = aT; b.appliesPackages = aP; }
  if (!aT && (has('appliesTreatments') || !cur)) b.treatmentIds = [];
  if (!aP && (has('appliesPackages') || !cur)) b.packageIds = [];
  return b;
}
