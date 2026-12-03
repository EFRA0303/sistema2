'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CountryCode } from 'libphonenumber-js/max';
import { DEFAULT_COUNTRY, composeE164, countries, countryByIso, formatPhone, isValidE164, parseStored } from '@/lib/phone';

/** Bandera pequeña (SVG). Se deduce del código de país; nunca se guarda en la base de datos. */
export function Flag({ iso, title }: { iso?: string | null; title?: string }) {
  if (!iso) return null;
  return <span className={`fi fi-${iso.toLowerCase()} ph-flag`} role="img" aria-label={title || iso} title={title} />;
}

/** Visualización: 🇧🇴 +591 75555555 (la bandera se calcula a partir del prefijo guardado). */
export function PhoneText({ value, empty = '—' }: { value?: string | null; empty?: string }) {
  const v = (value ?? '').trim();
  if (!v) return <>{empty}</>;
  const { country } = parseStored(v);
  return <span className="ph-text"><Flag iso={country} title={countryByIso(country)?.name} /><span>{formatPhone(v)}</span></span>;
}

/**
 * Campo de teléfono internacional. Emite el número en formato E.164 ("+59175555555"),
 * o '' si está vacío. País por defecto: Bolivia (+591), cambiable con el selector.
 */
export function PhoneInput({ value, onChange, required, disabled, placeholder = 'Número local', id }: {
  value?: string | null; onChange: (e164: string) => void; required?: boolean; disabled?: boolean; placeholder?: string; id?: string;
}) {
  const uid = useId();
  const init = useMemo(() => parseStored(value), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [country, setCountry] = useState<CountryCode>(init.country);
  const [local, setLocal] = useState(init.national);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const last = useRef(composeE164(init.country, init.national));

  // Si el valor cambia desde fuera (otro registro / reinicio del formulario), se vuelve a sincronizar
  useEffect(() => {
    const v = (value ?? '').trim();
    if (v === last.current) return;
    const p = parseStored(v);
    setCountry(p.country); setLocal(p.national); last.current = composeE164(p.country, p.national);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    setQ(''); setTimeout(() => search.current?.focus(), 30);
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); e.stopPropagation(); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc, true); };
  }, [open]);

  const list = useMemo(() => {
    const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const t = norm(q.trim()).replace(/^\+/, '');
    const all = countries();
    if (!t) return all;
    return all.filter((c) => norm(c.name).includes(t) || c.iso.toLowerCase() === t || c.dial.startsWith(t));
  }, [q]);

  const emit = (c: CountryCode, l: string) => { const e = composeE164(c, l); last.current = e; onChange(e); };
  const cur = countryByIso(country)!;
  const e164 = composeE164(country, local);
  const valid = isValidE164(e164);

  return (
    <div className="ph" ref={box}>
      <div className={'ph-field' + (disabled ? ' is-disabled' : '') + (e164 && !valid ? ' is-bad' : '')}>
        <button type="button" className="ph-country" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-label={`País: ${cur.name} +${cur.dial}`} onClick={() => setOpen((o) => !o)}>
          <Flag iso={country} title={cur.name} /><span className="ph-dial">+{cur.dial}</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
        <input id={id ?? uid} className="ph-num" type="tel" inputMode="tel" autoComplete="tel-national" value={local} disabled={disabled} required={required} placeholder={placeholder}
          onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 15 - cur.dial.length); setLocal(d); emit(country, d); }} />
      </div>
      {e164 && <div className={'ph-hint' + (valid ? '' : ' is-bad')}>{valid ? <>Se guardará como {e164}</> : <>Número incompleto o inválido para {cur.name} · se guardará como {e164}…</>}</div>}

      {open && (
        <div className="ph-pop" role="listbox">
          <div className="ph-search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar país o código…" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const c = list[0]; if (c) { setCountry(c.iso); emit(c.iso, local); setOpen(false); } } }} />
          </div>
          <ul>
            {list.map((c) => (
              <li key={c.iso} role="option" aria-selected={c.iso === country}>
                <button type="button" className={c.iso === country ? 'is-on' : ''} onClick={() => { setCountry(c.iso); emit(c.iso, local); setOpen(false); }}>
                  <Flag iso={c.iso} /><span className="ph-name">{c.name}</span><span className="ph-code">+{c.dial}</span>
                  <span className="ph-check">{c.iso === country ? '✓' : ''}</span>
                </button>
              </li>
            ))}
            {!list.length && <li className="ph-none">Sin resultados</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
