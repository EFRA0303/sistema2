'use client';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Opt = { value: string; label: string; disabled?: boolean; header?: boolean; end?: string; btn?: string };
const text = (n: React.ReactNode): string => React.Children.toArray(n).map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : React.isValidElement(c) ? text((c.props as any).children) : '')).join('');
function collect(children: React.ReactNode, out: Opt[] = []): Opt[] {
  React.Children.forEach(children, (c) => {
    if (!React.isValidElement(c)) return;
    const p: any = c.props;
    if (c.type === 'option') { const label = text(p.children); out.push({ value: p.value !== undefined ? String(p.value) : label, label, disabled: !!p.disabled, end: p['data-end'], btn: p['data-btn'] }); }
    else if (c.type === 'optgroup') { out.push({ value: `\u0000g${out.length}`, label: String(p.label ?? ''), disabled: true, header: true }); collect(p.children, out); }   // encabezado de grupo (no se puede elegir)
    else if (p?.children) collect(p.children, out);       // fragmentos / optgroup
  });
  return out;
}

/**
 * Sustituto del <select> nativo con el mismo uso (children <option>, value, onChange(e.target.value), required, disabled, className, style).
 * El menú desplegable usa los colores del sistema (modo claro y oscuro) y se muestra sobre modales sin recortarse.
 */
export function Select({ value, onChange, children, className, style, required, disabled, searchable, searchPlaceholder, ...rest }: {
  value?: string | number | null; onChange?: (e: { target: { value: string } }) => void; children?: React.ReactNode; className?: string; style?: React.CSSProperties;
  required?: boolean; disabled?: boolean; searchable?: boolean; searchPlaceholder?: string; 'aria-label'?: string; id?: string; title?: string; name?: string; autoFocus?: boolean;
}) {
  const opts = useMemo(() => collect(children), [children]);
  const v = value == null ? '' : String(value);
  const sel = opts.find((o) => o.value === v);
  const placeholder = opts.find((o) => o.value === '')?.label;
  const btn = useRef<HTMLButtonElement>(null); const menu = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false); const [cur, setCur] = useState(-1); const [q, setQ] = useState('');
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const shown = useMemo(() => {
    const t = q.trim(); if (!searchable || !t) return opts;
    const nq = norm(t); const m = t.match(/^(?:[a-z]+-?)?(\d+)$/i); const dn = m ? m[1].replace(/^0+/, '') : '';
    const codeNum = (l: string) => { const c = l.match(/[A-Za-z]+-0*(\d+)/); return c ? c[1] : ''; };
    const hit = opts.filter((o) => o.value !== '' && !o.header && (norm(o.label).includes(nq) || (dn !== '' && codeNum(o.label).startsWith(dn))));
    return dn ? [...hit].sort((a, b) => Number(codeNum(a.label) === dn ? 0 : 1) - Number(codeNum(b.label) === dn ? 0 : 1)) : hit;
  }, [opts, q, searchable]); // eslint-disable-line
  useEffect(() => { if (!open) setQ(''); }, [open]);
  useEffect(() => { if (open && q) setCur(shown.findIndex((o) => !o.disabled)); }, [q]); // eslint-disable-line
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number } | null>(null);

  const place = () => {
    const r = btn.current?.getBoundingClientRect(); if (!r) return;
    const below = window.innerHeight - r.bottom - 12, above = r.top - 12; const up = below < 200 && above > below;
    const width = Math.min(Math.max(r.width, opts.some((o) => o.header) ? 340 : 170), window.innerWidth - 16);
    setPos({ left: Math.min(r.left, window.innerWidth - width - 8), width, maxH: Math.min(280, up ? above : below), ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
  };
  useLayoutEffect(() => { if (open) place(); }, [open]); // eslint-disable-line
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!btn.current?.contains(t) && !menu.current?.contains(t)) setOpen(false); };
    const scroll = (e: Event) => { if (!menu.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', down); window.addEventListener('scroll', scroll, true); window.addEventListener('resize', place);
    return () => { document.removeEventListener('mousedown', down); window.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', place); };
  }, [open]); // eslint-disable-line
  useEffect(() => { if (open && cur >= 0) (menu.current?.children[cur] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' }); }, [cur, open]);

  const choose = (o: Opt) => { if (o.disabled) return; onChange?.({ target: { value: o.value } }); setOpen(false); btn.current?.focus(); };
  function key(e: React.KeyboardEvent) {
    if (disabled) return;
    if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setOpen(true); setCur(opts.findIndex((o) => o.value === v)); return; }
      const d = e.key === 'ArrowDown' ? 1 : -1; let i = cur;
      for (let n = 0; n < shown.length; n++) { i = (i + d + shown.length) % shown.length; if (!shown[i].disabled) break; }
      setCur(i);
    } else if ((e.key === 'Enter' || (e.key === ' ' && !searchable)) && open && cur >= 0 && shown[cur]) { e.preventDefault(); choose(shown[cur]); }
    else if (searchable && !open && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { setOpen(true); setQ(e.key); e.preventDefault(); }
    else if (e.key === 'Tab') setOpen(false);
  }

  return (
    <>
      <button ref={btn} type="button" disabled={disabled} className={(className ?? '') + ' sel-btn'} style={style} aria-haspopup="listbox" aria-expanded={open}
        aria-label={rest['aria-label']} id={rest.id} title={rest.title} autoFocus={rest.autoFocus} onKeyDown={key}
        onClick={() => { setOpen((o) => !o); setCur(opts.findIndex((o) => o.value === v)); }}>
        <span className={'sel-txt' + (sel && sel.value !== '' ? '' : ' sel-ph')}>{sel ? sel.btn ?? sel.label : placeholder ?? ''}</span>
        <svg className={'sel-chev' + (open ? ' sel-chev--up' : '')} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
        {required && <input className="sel-req" tabIndex={-1} aria-hidden="true" required value={v} onChange={() => {}} />}
      </button>
      {open && pos && createPortal(
        <ul ref={menu} className="dd-menu sel-menu" role="listbox" style={{ position: 'fixed', left: pos.left, right: 'auto', width: pos.width, top: pos.top ?? 'auto', bottom: pos.bottom ?? 'auto', maxHeight: pos.maxH }}>
          {searchable && <li className="sel-search" onMouseDown={(e) => e.stopPropagation()}><input autoFocus className="input" placeholder={searchPlaceholder ?? 'Escriba para buscar…'} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} /></li>}
          {!shown.length && <li className="dis"><span>Sin resultados</span></li>}
          {shown.map((o, i) => (
            o.header ? <li key={i} className="sel-grp" role="presentation" onMouseDown={(e) => e.preventDefault()}><span>{o.label}</span></li> :
            <li key={i} role="option" aria-selected={o.value === v} aria-disabled={o.disabled}
              className={(o.value === v ? 'on ' : '') + (i === cur && !o.disabled ? 'cur ' : '') + (o.disabled ? 'dis' : '')}
              onMouseEnter={() => setCur(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}>
              <span>{o.label}</span>{o.end && <em className="sel-end">{o.end}</em>}{o.value === v && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>}
            </li>
          ))}
        </ul>, document.body)}
    </>
  );
}
