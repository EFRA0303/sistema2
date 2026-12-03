import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';

/** País por defecto del sistema */
export const DEFAULT_COUNTRY: CountryCode = 'BO';
const MAX_DIGITS = 15; // E.164

export interface Country { iso: CountryCode; name: string; dial: string }

let _countries: Country[] | null = null;
/** Lista de países (nombre en español). Bolivia va primero; el resto por orden alfabético. */
export function countries(): Country[] {
  if (_countries) return _countries;
  let dn: Intl.DisplayNames | null = null;
  try { dn = new Intl.DisplayNames(['es'], { type: 'region' }); } catch { /* navegador antiguo */ }
  const all = getCountries().map((iso) => ({ iso, name: dn?.of(iso) || iso, dial: getCountryCallingCode(iso) }));
  all.sort((a, b) => (a.iso === DEFAULT_COUNTRY ? -1 : b.iso === DEFAULT_COUNTRY ? 1 : a.name.localeCompare(b.name, 'es')));
  return (_countries = all);
}
export const countryByIso = (iso?: string | null) => countries().find((c) => c.iso === iso);

const digits = (s: string) => s.replace(/\D/g, '');

/** Número local (solo dígitos) + país → E.164 ("+591…"). Sin dígitos devuelve ''. No valida. */
export function composeE164(country: CountryCode, local: string): string {
  const d = digits(local).replace(/^0+/, '');
  return d ? `+${getCountryCallingCode(country)}${d}`.slice(0, MAX_DIGITS + 1) : '';
}

/** Bolivia: la librería aún no conoce los rangos nuevos (p. ej. Entel 5xxxxxxx); se aceptan 8 dígitos que empiecen con 2-7. */
const BO_OK = /^\+591[2-7]\d{7}$/;

/** ¿Es un número internacional válido? (largo y prefijo correctos para su país) */
export function isValidE164(value?: string | null): boolean {
  if (!value) return false;
  if (BO_OK.test(value.replace(/[\s-]/g, ''))) return true;
  const p = parsePhoneNumberFromString(value);
  return !!p && p.isValid();
}

export interface Parsed { country: CountryCode; national: string; valid: boolean }
/** Descompone un valor guardado. La bandera se deduce SIEMPRE del prefijo; nunca se guarda. */
export function parseStored(value?: string | null): Parsed {
  const v = (value ?? '').trim();
  if (!v) return { country: DEFAULT_COUNTRY, national: '', valid: false };
  if (!v.startsWith('+')) return { country: DEFAULT_COUNTRY, national: digits(v).replace(/^0+/, ''), valid: false }; // dato antiguo sin prefijo
  const p = parsePhoneNumberFromString(v);
  if (p?.country) return { country: p.country, national: p.nationalNumber, valid: p.isValid() || BO_OK.test('+' + digits(v)) };
  // Prefijo compartido o número incompleto: se busca el código de país más largo que coincida
  const d = digits(v);
  const cands = countries().filter((c) => d.startsWith(c.dial)).sort((a, b) => b.dial.length - a.dial.length);
  const best = cands[0];
  return best ? { country: best.iso, national: d.slice(best.dial.length), valid: BO_OK.test('+' + d) } : { country: DEFAULT_COUNTRY, national: d, valid: false };
}

/** "+591 75555555" / "+54 91123456789" (formato de visualización). Datos antiguos sin "+" se asumen de Bolivia. */
export function formatPhone(value?: string | null): string {
  const v = (value ?? '').trim();
  if (!v) return '';
  const { country, national } = parseStored(v);
  return national ? `+${getCountryCallingCode(country)} ${national}` : v;
}

/** Dígitos para WhatsApp (E.164 sin "+"). '' si el número no es válido. */
export function whatsappDigits(value?: string | null): string {
  const { country, national } = parseStored(value);
  const full = `+${getCountryCallingCode(country)}${national}`;
  return isValidE164(full) ? full.slice(1) : '';
}

/** Datos antiguos ("71234567") → E.164 asumiendo Bolivia. Valores ya internacionales se devuelven igual. */
export function normalizeLegacy(value?: string | null): string {
  const v = (value ?? '').trim();
  if (!v || v.startsWith('+')) return v;
  const p = parseStored(v);
  return composeE164(p.country, p.national);
}
