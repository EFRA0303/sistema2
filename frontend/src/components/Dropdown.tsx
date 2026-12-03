'use client';
import { useEffect, useRef, useState } from 'react';

/** Desplegable con el estilo del sistema (reemplaza al <select> nativo, cuyo menú no se puede colorear). */
export function Dropdown({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  const [open, setOpen] = useState(false); const [cur, setCur] = useState(-1); const box = useRef<HTMLDivElement>(null);
  const sel = options.find((o) => o.value === value) ?? options[0];
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', down); return () => document.removeEventListener('mousedown', down);
  }, [open]);
  function key(e: React.KeyboardEvent) {
    if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) { setOpen(true); setCur(options.findIndex((o) => o.value === value)); } else setCur((c) => (c + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length); }
    else if ((e.key === 'Enter' || e.key === ' ') && open && cur >= 0) { e.preventDefault(); onChange(options[cur].value); setOpen(false); }
  }
  return (
    <div className="dd" ref={box} onKeyDown={key}>
      <button type="button" className="dd-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => { setOpen((o) => !o); setCur(options.findIndex((o) => o.value === value)); }}>
        <small>{label}</small><b>{sel?.label}</b>
        <svg className={'dd-chev' + (open ? ' dd-chev--up' : '')} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <ul className="dd-menu" role="listbox">
          {options.map((o, i) => (
            <li key={o.value} role="option" aria-selected={o.value === value} className={(o.value === value ? 'on ' : '') + (i === cur ? 'cur' : '')}
              onMouseEnter={() => setCur(i)} onClick={() => { onChange(o.value); setOpen(false); }}>
              <span>{o.label}</span>{o.value === value && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
