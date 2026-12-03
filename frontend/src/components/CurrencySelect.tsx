'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMMON_CURRENCIES, currencyCountry, currencyList } from '@/lib/currency';

/** Selector de moneda ISO 4217: insignia con el código, nombre y país; con buscador. */
export function CurrencySelect({ value, onChange, disabled }: { value: string; onChange: (code: string) => void; disabled?: boolean }) {
  const list = useMemo(() => currencyList().map((c) => ({ ...c, country: currencyCountry(c.code) })), []);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const cur = list.find((c) => c.code === value) ?? { code: value, name: value, symbol: value, country: '', common: false };

  useEffect(() => {
    if (!open) return;
    setQ(''); setTimeout(() => search.current?.focus(), 30);
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); e.stopPropagation(); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc, true); };
  }, [open]);

  const shown = useMemo(() => {
    const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const t = norm(q.trim());
    if (!t) return list;
    return list.filter((c) => c.code.toLowerCase().includes(t) || norm(c.name).includes(t) || norm(c.country).includes(t));
  }, [q, list]);

  const pick = (code: string) => { onChange(code); setOpen(false); };
  return (
    <div className="ph cs" ref={box}>
      <button type="button" className="cs-btn" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="cs-badge">{cur.code}</span>
        <span className="cs-txt"><b>{cur.name}</b><small>{cur.country || cur.symbol}</small></span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="ph-pop cs-pop" role="listbox">
          <div className="ph-search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar moneda, código o país…"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (shown[0]) pick(shown[0].code); } }} />
          </div>
          <ul>
            {shown.map((c, i) => (
              <li key={c.code} role="option" aria-selected={c.code === value}>
                {!q && i === COMMON_CURRENCIES.length && <div className="cs-sep">Otras monedas (ISO 4217)</div>}
                {!q && i === 0 && <div className="cs-sep">Más usadas</div>}
                <button type="button" className={c.code === value ? 'is-on' : ''} onClick={() => pick(c.code)}>
                  <span className="cs-badge cs-badge--sm">{c.code}</span>
                  <span className="cs-txt"><b>{c.name}</b>{c.country && <small>{c.country}</small>}</span>
                  <span className="ph-code">{c.symbol}</span><span className="ph-check">{c.code === value ? '✓' : ''}</span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="ph-none">Sin resultados</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
