import { BadRequestException, CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import { Observable } from 'rxjs';

/** País asumido cuando llega un número sin prefijo internacional (datos antiguos o integraciones) */
export const DEFAULT_COUNTRY: CountryCode = 'BO';

/** Devuelve el número en formato E.164 ("+59175555555") o null si no es válido. */
export function toE164(raw: string, country: CountryCode = DEFAULT_COUNTRY): string | null {
  const v = String(raw ?? '').trim();
  if (!v) return null;
  const p = v.startsWith('+') || v.startsWith('00')
    ? parsePhoneNumberFromString(v.startsWith('00') ? '+' + v.slice(2) : v)
    : parsePhoneNumberFromString(v, country);
  if (p && p.isValid()) return p.number;
  // Bolivia: rangos nuevos (p. ej. Entel 5xxxxxxx) que la librería aún no reconoce
  const d = p ? p.number.replace(/\D/g, '') : '';
  return /^591[2-7]\d{7}$/.test(d) ? '+' + d : null;
}

/** Campos de teléfono que se normalizan automáticamente en cualquier módulo */
const PHONE_KEY = /^(phone\d*|whatsapp|mobile|celular|telefono\d*)$/i;

/**
 * Todo teléfono que entra por la API se guarda en E.164. Si no es válido se rechaza con 400.
 * Se aplica de forma global: cualquier módulo nuevo con un campo `phone…` queda cubierto sin código extra.
 */
@Injectable()
export class PhoneNormalizeInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<any> {
    const req = ctx.switchToHttp().getRequest();
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
      for (const k of Object.keys(req.body)) {
        if (!PHONE_KEY.test(k)) continue;
        const v = req.body[k];
        if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) { req.body[k] = null; continue; }
        if (typeof v !== 'string' && typeof v !== 'number') throw new BadRequestException('Teléfono inválido');
        const e = toE164(String(v));
        if (!e) throw new BadRequestException('El teléfono no es válido. Use el formato internacional, por ejemplo +591 75555555.');
        req.body[k] = e;
      }
    }
    return next.handle();
  }
}
