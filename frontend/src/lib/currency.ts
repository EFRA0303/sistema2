/**
 * Moneda del sistema (configurable en Empresa). En la base de datos los importes son números puros;
 * aquí se decide solo cómo se muestran: símbolo según el código ISO 4217 y formato con Intl.NumberFormat.
 */
export const DEFAULT_CURRENCY = 'BOB';
const KEY = 'spa_currency';
const LOCALE = 'es-BO'; // separadores: 1.250,50

/** Símbolos propios (los de Intl para es-BO a menudo devuelven solo el código o un "$" ambiguo). */
const SYMBOLS: Record<string, string> = {
  BOB: 'Bs.', USD: 'US$', EUR: '€', PEN: 'S/', CLP: 'CLP$', ARS: 'AR$', BRL: 'R$', COP: 'COL$', MXN: 'MX$',
  PYG: '₲', UYU: '$U', VES: 'Bs.S', GBP: '£', JPY: '¥', CAD: 'CA$', CHF: 'CHF', CNY: 'CN¥', CRC: '₡', DOP: 'RD$',
  GTQ: 'Q', HNL: 'L', NIO: 'C$', PAB: 'B/.', CUP: '$MN',
};
/** Monedas habituales (se muestran primero en el selector de Empresa) */
export const COMMON_CURRENCIES = ['BOB', 'USD', 'EUR', 'PEN', 'CLP', 'ARS', 'BRL', 'COP', 'MXN', 'PYG', 'UYU', 'VES'];

let current = DEFAULT_CURRENCY;
try { const c = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null; if (c && /^[A-Z]{3}$/.test(c)) current = c; } catch { /* sin almacenamiento */ }

export const getCurrency = () => current;
export function setCurrency(code?: string | null) {
  const c = (code || DEFAULT_CURRENCY).toUpperCase();
  current = c;
  try { localStorage.setItem(KEY, c); } catch { /* ignorar */ }
}

const cache = new Map<string, Intl.NumberFormat>();
function nf(code: string) {
  let f = cache.get(code);
  if (!f) {
    let digits = 2;
    try { digits = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2; } catch { /* código desconocido */ }
    f = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    cache.set(code, f);
  }
  return f;
}

export function currencySymbol(code: string = current): string {
  if (SYMBOLS[code]) return SYMBOLS[code];
  try {
    const p = new Intl.NumberFormat('es', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(1).find((x) => x.type === 'currency');
    return p?.value || code;
  } catch { return code; }
}

/** 150 → "Bs. 150,00" · 250.5 → "Bs. 250,50" (según la moneda configurada) */
export function formatMoney(n?: number | string | null, code: string = current): string {
  const v = Number(n ?? 0);
  const num = nf(code).format(Math.abs(Number.isFinite(v) ? v : 0));
  return `${v < 0 ? '-' : ''}${currencySymbol(code)} ${num}`;
}

export function currencyName(code: string): string {
  try { return new Intl.DisplayNames(['es'], { type: 'currency' }).of(code) || code; } catch { return code; }
}

/** Todas las monedas ISO 4217 que conoce el navegador: habituales primero, luego el resto por nombre */
export function currencyList(): { code: string; name: string; symbol: string; common: boolean }[] {
  let all: string[] = [];
  try { all = (Intl as any).supportedValuesOf('currency'); } catch { all = COMMON_CURRENCIES; }
  const rows = all.map((code) => ({ code, name: currencyName(code), symbol: currencySymbol(code), common: COMMON_CURRENCIES.includes(code) }));
  const common = COMMON_CURRENCIES.map((c) => rows.find((r) => r.code === c)).filter(Boolean) as typeof rows;
  const rest = rows.filter((r) => !r.common).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return [...common, ...rest];
}

/** País (ISO 3166) de las monedas habituales, solo para el subtítulo del selector */
const REGION: Record<string, string> = {
  BOB: 'BO', USD: 'US', PEN: 'PE', CLP: 'CL', ARS: 'AR', BRL: 'BR', COP: 'CO', MXN: 'MX', PYG: 'PY', UYU: 'UY', VES: 'VE',
  GBP: 'GB', JPY: 'JP', CAD: 'CA', CHF: 'CH', CNY: 'CN', CRC: 'CR', DOP: 'DO', GTQ: 'GT', HNL: 'HN', NIO: 'NI', PAB: 'PA', CUP: 'CU',
  AUD: 'AU', NZD: 'NZ', INR: 'IN', KRW: 'KR', RUB: 'RU', ZAR: 'ZA', TRY: 'TR', SEK: 'SE', NOK: 'NO', DKK: 'DK', PLN: 'PL', CZK: 'CZ',
  HUF: 'HU', ILS: 'IL', AED: 'AE', SAR: 'SA', EGP: 'EG', NGN: 'NG', KES: 'KE', THB: 'TH', IDR: 'ID', MYR: 'MY', PHP: 'PH', SGD: 'SG', HKD: 'HK', TWD: 'TW', VND: 'VN',
};
/** "Bolivia", "Zona euro"… ('' si no se conoce) */
export function currencyCountry(code: string): string {
  if (code === 'EUR') return 'Zona euro';
  const r = REGION[code];
  if (!r) return '';
  try { return new Intl.DisplayNames(['es'], { type: 'region' }).of(r) || ''; } catch { return ''; }
}
