'use client';
import { promoBadge } from '@/lib/promo';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/api';
import { money, todayStr } from '@/lib/format';
import { Select } from '@/components/Select';
import { useRef } from 'react';

export type ServiceValue = { key: string; treatmentId: string; note?: string; durationMinutes?: number; keys?: string[]; treatmentIds?: string[]; patientTreatmentIds?: string[] };
type Tr = { id: string; code?: string | null; name: string; price: number; durationMinutes: number; active: boolean };
type Pk = { id: string; code?: string | null; name: string; price: number; items: { treatmentId: string; sessions: number }[]; active: boolean };
type Pr = { id: string; code?: string | null; name: string; discountPercent: number; startsOn: string | null; endsOn: string | null; active: boolean };
const list = (path: string) => api(path, { query: { limit: 1000 } }).then((r: any) => (r.data ?? r) as any[]).catch(() => [] as any[]);
const dmy = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-BO', { day: '2-digit', month: 'short', timeZone: 'UTC' });

/**
 * Selector de servicio para la cita, agrupado como en el sistema 1: Servicios · Paquetes · Promociones.
 * Las promociones con fecha de lanzamiento futura aparecen deshabilitadas, al final, con «Muy pronto».
 */
export function ServicePicker({ value, onChange, initialTreatmentId, patientId, initialServices }: { value: ServiceValue | '' | undefined; onChange: (v: ServiceValue | '') => void; initialTreatmentId?: string; patientId?: string; initialServices?: { id: string; name: string; minutes: number }[] | null }) {
  const [trs, setTrs] = useState<Tr[]>([]); const [pks, setPks] = useState<Pk[]>([]); const [prs, setPrs] = useState<Pr[]>([]);
  // Compras del paciente con sesiones disponibles (agrupadas por compra)
  const [own, setOwn] = useState<any[]>([]);
  useEffect(() => { if (!patientId) { setOwn([]); return; } api('/patient-treatments', { query: { patientId, limit: 500 } }).then((r: any) => setOwn((r.data ?? []).filter((x: any) => ['active', 'in_progress', 'finished'].includes(x.status)))).catch(() => setOwn([])); }, [patientId]);
  const buys = useMemo(() => {
    const m = new Map<string, any[]>(); for (const r of own) { const k = r.saleNoteId ?? r.id; m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()].filter(([, rows]) => rows.some((r: any) => r.status !== 'finished' && r.usedSessions < r.totalSessions)).map(([k, rows]) => { const pk = rows[0].package; const left = rows.reduce((n, r) => n + r.totalSessions - r.usedSessions, 0);
      return { key: k, rows, name: pk ? (pk.custom ? String(pk.name).split(' · ')[0] : pk.name) : rows[0].treatment?.name ?? 'Tratamiento', code: pk?.code ?? rows[0].treatment?.code ?? '', left, multi: new Set(rows.map((r) => r.treatmentId)).size > 1, pkg: !!pk }; });
  }, [own]);
  useEffect(() => { list('/treatments').then(setTrs); list('/packages').then((x) => setPks(x.filter((p: any) => !p.custom))); list('/promotions').then(setPrs); }, []);
  const today = todayStr();
  const tById = useMemo(() => new Map(trs.map((t) => [t.id, t])), [trs]);
  const active = trs.filter((t) => t.active);
  const pkgs = pks.filter((p) => p.active && p.items?.length);
  const live = prs.filter((p) => p.active && (!p.startsOn || p.startsOn <= today) && (!p.endsOn || p.endsOn >= today));
  const soon = prs.filter((p) => p.active && p.startsOn && p.startsOn > today).sort((a, b) => String(a.startsOn).localeCompare(String(b.startsOn)));

  // Edición de una cita existente: se muestra su servicio
  const multiInit = (initialServices?.length ?? 0) > 1 ? initialServices! : null;
  useEffect(() => {
    if (value) return;
    if (multiInit) onChange({ key: 'm:init', treatmentId: multiInit[0].id, treatmentIds: multiInit.map((x) => x.id), durationMinutes: multiInit.reduce((n, x) => n + (x.minutes || 0), 0) });
    else if (initialTreatmentId && trs.length) onChange({ key: `t:${initialTreatmentId}`, treatmentId: initialTreatmentId });
  }, [initialTreatmentId, trs.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const v = value || undefined; const kind = v?.key.split(':')[0]; const id = v?.key.split(':')[1];
  const pkg = kind === 'p' ? pkgs.find((p) => p.id === id) : undefined; const promo = kind === 'r' ? live.find((p) => p.id === id) : undefined;
  const pkgTreatments = pkg ? [...new Set(pkg.items.map((i) => i.treatmentId))].map((x) => tById.get(x)).filter(Boolean) as Tr[] : [];

  // Si el paciente ya adquirió algo, solo se ofrecen sus compras (sin sueltos/paquetes/promociones del catálogo)
  const buyInfo = (b: any) => { const ts = [...new Map(b.rows.map((r: any) => [r.treatmentId, r])).values()] as any[]; const mins = ts.reduce((n, r) => n + (r.treatment?.durationMinutes ?? 0), 0); return { ts, mins }; };
  const ownItems: Item[] = buys.flatMap((b) => { const { ts } = buyInfo(b); const grp = `${b.code ? `${b.code} · ` : ''}${b.name}`; return ts.map((r: any) => { const left = b.rows.filter((x: any) => x.treatmentId === r.treatmentId).reduce((n: number, x: any) => n + x.totalSessions - x.usedSessions, 0); const mn = r.treatment?.durationMinutes; const ses = `${left} ${left === 1 ? 'sesión' : 'sesiones'}`; const rs = b.rows.filter((x: any) => x.treatmentId === r.treatmentId); const done = rs.every((x: any) => x.status === 'finished' || x.usedSessions >= x.totalSessions); const used = rs.reduce((n: number, x: any) => n + x.usedSessions, 0); const tot = rs.reduce((n: number, x: any) => n + x.totalSessions, 0); return { key: `a:${b.key}:${r.treatmentId}`, group: grp, code: r.treatment?.code ?? '', name: r.treatment?.name ?? 'Tratamiento', done, started: !done && used > 0, meta: done ? `Finalizado · ${used}/${tot} sesiones` : `${mn ? `${mn} min · ` : ''}${used}/${tot} sesiones`, label: `${r.treatment?.name ?? 'Tratamiento'}${b.pkg ? ` · ${b.name}` : ''} · ${ses}`, disabled: left <= 0 || done }; }); });
  const onlyOwn = !!patientId && buys.length > 0 && !initialTreatmentId;
  const auto = useRef(false);
  useEffect(() => { const open1 = ownItems.filter((x) => !x.disabled); if (onlyOwn && open1.length === 1 && !value && !auto.current) { auto.current = true; pick(open1[0].key); } }, [onlyOwn, ownItems.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const items: Item[] = [
    ...(multiInit ? [{ key: 'm:init', group: 'Servicios de esta cita', code: '', name: multiInit.map((x) => x.name).join(' + '), meta: `${multiInit.reduce((n, x) => n + (x.minutes || 0), 0)} min`, label: multiInit.map((x) => x.name).join(' + ') } as Item] : []),
    ...ownItems,
    ...(onlyOwn ? [] : active).map((t) => ({ key: `t:${t.id}`, group: 'Tratamientos sueltos', code: t.code ?? '', name: t.name, meta: `${t.durationMinutes} min · ${money(t.price)}`, label: `${t.name} · ${t.durationMinutes} min · ${money(t.price)}` })),
    ...(onlyOwn ? [] : pkgs).map((p) => ({ key: `p:${p.id}`, group: 'Paquetes', code: p.code ?? '', name: p.name, meta: `${p.items.reduce((n, i) => n + (i.sessions || 0), 0)} sesiones · ${money(p.price)}`, label: `${p.name} · ${money(p.price)}` })),
    ...(onlyOwn ? [] : live).map((r) => ({ key: `r:${r.id}`, group: 'Promociones', code: r.code ?? '', name: r.name, meta: promoBadge(r), label: `${r.name} · ${promoBadge(r)}` })),
    ...(onlyOwn ? [] : soon).map((r) => ({ key: `soon:${r.id}`, group: 'Promociones', code: r.code ?? '', name: r.name, meta: `Muy pronto · desde ${dmy(r.startsOn!)}`, label: r.name, disabled: true })),
  ];
  const chosen = v?.treatmentId ? tById.get(v.treatmentId) : undefined;
  // Selección múltiple (compras del paciente): cada casilla es «a:<compra>:<tratamiento>»
  const selKeys: string[] = onlyOwn ? (v?.keys ?? []) : [];
  const selItems = selKeys.map((k) => ownItems.find((x) => x.key === k)).filter(Boolean) as Item[];
  function emit(keys: string[]) {
    if (!keys.length) return onChange('');
    const tids = [...new Set(keys.map((k) => k.split(':')[2]))];
    const rows = keys.map((k) => { const [, bk, tid] = k.split(':'); const b = buys.find((x) => x.key === bk); return { b, r: b?.rows.find((x: any) => x.treatmentId === tid) }; });
    const mins = tids.reduce((n, tid) => n + (rows.find((x) => x.r?.treatmentId === tid)?.r?.treatment?.durationMinutes ?? 0), 0);
    const pk = [...new Set(rows.filter((x) => x.b?.pkg).map((x) => String(x.b?.name)))];
    // el tratamiento exacto (compra) de cada casilla marcada, para descontar de ese paquete y no de otro
    const ptIds = tids.map((tid) => { const x = rows.find((y) => y.r?.treatmentId === tid); return x?.b?.rows.find((r: any) => r.treatmentId === tid && r.status !== 'finished' && r.usedSessions < r.totalSessions)?.id as string | undefined; });
    onChange({ key: keys[0], keys, treatmentId: tids[0], treatmentIds: tids, patientTreatmentIds: ptIds.every(Boolean) ? (ptIds as string[]) : undefined, durationMinutes: mins || undefined, note: pk.length ? `Paquete adquirido: ${pk.join(' + ')}` : undefined });
  }
  // un tratamiento se marca una sola vez: si está en dos compras, al marcar una se reemplaza la otra
  function toggle(key: string, only?: boolean) { const tid = key.split(':')[2]; emit(selKeys.includes(key) ? selKeys.filter((k) => k !== key) : [...selKeys.filter((k) => k.split(':')[2] !== tid), key]); void only; }
  function pick(key: string) {
    if (!key) return onChange('');
    const [k, i] = key.split(':');
    if (k === 'a') return toggle(key, true);
    if (k === 'm') return;
    if (k === 't') return onChange({ key, treatmentId: i });
    if (k === 'p') { const p = pkgs.find((x) => x.id === i)!; const ts = [...new Set(p.items.map((x) => x.treatmentId))]; return onChange({ key, treatmentId: ts.length === 1 ? ts[0] : '', note: `Paquete: ${p.name}` }); }
    const r = live.find((x) => x.id === i)!; return onChange({ key, treatmentId: '', note: `Promoción: ${r.name} (${promoBadge(r)})` });
  }

  // Las etiquetas de los tratamientos marcados van en la línea del título «Servicio» (si el formulario ofrece ese lugar)
  const root = useRef<HTMLDivElement>(null); const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setSlot((root.current?.parentElement?.querySelector('.svc-slot') as HTMLElement) ?? null); }, []);
  const chipsEl = onlyOwn && selItems.length > 0 ? <div className="svc-chips">{selItems.map((i) => <span key={i.key} className="svc-chip">{i.name}<button type="button" aria-label={`Quitar ${i.name}`} onClick={() => toggle(i.key)}>×</button></span>)}</div> : null;
  return (
    <div ref={root} className="stack" style={{ gap: 8 }}>
      <ServiceCombo value={v?.key ?? ''} items={items} onPick={pick} multi={onlyOwn} selected={selKeys} summary={selItems.length ? (selItems.length === 1 ? selItems[0].name : `${selItems.length} tratamientos seleccionados`) : ''} placeholder={onlyOwn ? 'Marque los tratamientos de esta cita' : undefined} />
      {chipsEl && (slot ? createPortal(chipsEl, slot) : chipsEl)}
      {(pkg && pkgTreatments.length > 1) || promo ? (
        <div>
          <label className="f req">{pkg ? 'Servicio del paquete para esta cita' : 'Servicio al que aplica la promoción'}</label>
          <Select className="input" required value={v?.treatmentId ?? ''} onChange={(e) => onChange({ ...v!, treatmentId: e.target.value })}>
            <option value="">— Seleccione —</option>{(pkg ? pkgTreatments : active).map((t) => <option key={t.id} value={t.id}>{t.name} · {t.durationMinutes} min</option>)}
          </Select>
        </div>
      ) : null}
      {chosen && !onlyOwn && <div className="svc-dur">⏱ {v?.durationMinutes ? 'El paquete completo ocupa' : 'Este servicio ocupa'} <b>{v?.durationMinutes ?? chosen.durationMinutes} min</b>{(v?.durationMinutes ?? chosen.durationMinutes) >= 60 ? ` (${Math.floor((v?.durationMinutes ?? chosen.durationMinutes) / 60)} h${(v?.durationMinutes ?? chosen.durationMinutes) % 60 ? ` ${(v?.durationMinutes ?? chosen.durationMinutes) % 60} min` : ''})` : ''} en la agenda</div>}
    </div>
  );
}

export type Item = { key: string; group: string; code: string; name: string; meta: string; label: string; disabled?: boolean; done?: boolean; started?: boolean };
const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function Hl({ text, q }: { text: string; q: string }) {
  const i = q ? norm(text).indexOf(q) : -1;
  return i < 0 ? <>{text}</> : <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

/** Campo «Servicio» que es a la vez el buscador: se escribe el nombre o el código y la lista se filtra por grupos. */
export function ServiceCombo({ value, items, onPick, placeholder, multi, selected, summary }: { value: string; items: Item[]; onPick: (key: string) => void; placeholder?: string; multi?: boolean; selected?: string[]; summary?: string }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [hi, setHi] = useState(0);
  const [pos, setPos] = useState({ left: 0, top: 0, width: 0, max: 320 }); const box = useRef<HTMLDivElement>(null); const inp = useRef<HTMLInputElement>(null);
  const cur = items.find((i) => i.key === value);
  const nq = norm(q.trim());
  const shown = useMemo(() => items.filter((i) => !nq || norm(i.name).includes(nq) || norm(i.code).includes(nq)), [items, nq]);
  const flat = shown.filter((i) => !i.disabled);
  const groups = [...new Set(shown.map((i) => i.group))].map((g) => [g, shown.filter((i) => i.group === g)] as const).filter(([, l]) => l.length);
  useEffect(() => setHi(0), [nq]);
  useEffect(() => {
    if (!open) return;
    const place = () => { const r = inp.current!.getBoundingClientRect(); const below = window.innerHeight - r.bottom - 12; const up = r.top - 12; const useUp = below < 220 && up > below; setPos({ left: r.left, width: r.width, top: useUp ? Math.max(8, r.top - Math.min(340, up) - 4) : r.bottom + 4, max: Math.min(340, useUp ? up : below) }); };
    place(); const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !inp.current?.contains(e.target as Node)) close(); };
    document.addEventListener('mousedown', off); window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    return () => { document.removeEventListener('mousedown', off); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  function close() { setOpen(false); setQ(''); }
  function choose(i: Item) { onPick(i.key); if (multi) { inp.current?.focus(); return; } close(); inp.current?.blur(); }
  function key(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(flat.length - 1, h + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (open && flat[hi]) choose(flat[hi]); }
    else if (e.key === 'Escape') { e.stopPropagation(); close(); }
  }
  return (
    <div className="svc-combo">
      <div className="svc-in">
        <input ref={inp} className="input" role="combobox" aria-expanded={open} aria-autocomplete="list" placeholder={open ? 'Escriba el nombre o el código (ej. carbo, TRA-0006, PAQ-0002)…' : (placeholder ?? 'Seleccionar servicio, paquete o promoción')}
          value={open ? q : (multi ? (summary ?? '') : (cur?.label ?? ''))} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={key} autoComplete="off" />
        {(multi ? !!selected?.length : !!value) && !open && <button type="button" className="svc-x" aria-label="Quitar servicio" onClick={() => onPick('')}>×</button>}
      </div>
      {open && (
        <div ref={box} className="svc-dd" style={{ left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.max }} role="listbox">
          {!groups.length && <div className="svc-empty">Sin resultados para «{q}»</div>}
          {groups.map(([g, list]) => (
            <div key={g}><div className="svc-g">{g}</div>
              {list.map((i) => { const idx = flat.indexOf(i); return (
                <div key={i.key} role="option" aria-selected={multi ? !!selected?.includes(i.key) : i.key === value} aria-disabled={i.disabled} className={'svc-o' + (i.done ? ' done' : i.started ? ' started' : '') + (idx === hi ? ' hi' : '') + ((multi ? selected?.includes(i.key) : i.key === value) ? ' on' : '') + (i.disabled ? ' dis' : '')}
                  onMouseEnter={() => idx >= 0 && setHi(idx)} onMouseDown={(e) => { e.preventDefault(); if (!i.disabled) choose(i); }}>
                  {multi && <span className={'svc-ck' + (i.done ? ' done' : selected?.includes(i.key) ? ' on' : '')} aria-hidden="true">{i.done || selected?.includes(i.key) ? '✓' : ''}</span>}{i.code && <span className="svc-cd"><Hl text={i.code} q={nq} /></span>}<span className="svc-nm"><Hl text={i.name} q={nq} /></span><small>{i.meta}</small>
                </div>); })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
