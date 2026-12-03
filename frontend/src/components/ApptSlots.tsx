'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { EMPTY_AV, EMPTY_BH, bizDay, canWork, permissionsOn, toClock, workRanges, isConfigured, type AvData, type BH } from '@/lib/availability';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const minsOf = (v: string) => { const d = new Date(v); return d.getHours() * 60 + d.getMinutes(); };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const longDay = (s: string) => cap(parse(s).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' }));
const monthName = (y: number, m: number) => cap(new Date(y, m, 1).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' }));
const list = (path: string, query: any = {}) => api(path, { query: { limit: 1000, ...query } }).then((r: any) => (r.data ?? r) as any[]).catch(() => [] as any[]);
const t12 = (m: number) => { const h = Math.floor(m / 60), r = m % 60; return `${h % 12 || 12}:${String(r).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`; };
const hoursTxt = (m: number) => { const h = Math.floor(m / 60), r = m % 60; return h && r ? `${h} h ${r} min` : h ? `${h} h` : `${r} min`; };

/**
 * Selector visual de disponibilidad para «Nueva cita»: ① calendario del mes con los días que tienen espacio,
 * ② franja del día elegido (libre / ocupado / pausa) y ③ horas de inicio posibles. Llena solos Inicio y Fin.
 * Las citas de otros pacientes solo se muestran como «Ocupado» (sin nombres).
 */
export function ApptSlots({ values, set, forceDur }: { values: any; set: (patch: any) => void; forceDur?: number }) {
  const today = iso(new Date());
  const phId: string = values?.physiotherapistId || '';
  const startsAt: string = values?.startsAt || '';
  const tid: string = values?.treatmentId?.treatmentId || '';
  const ownId: string | undefined = values?.id;

  const [av, setAv] = useState<AvData>(EMPTY_AV); const [bh, setBh] = useState<BH>(EMPTY_BH);
  const [trs, setTrs] = useState<any[]>([]); const [physios, setPhysios] = useState<any[]>([]);
  const [rows, setRows] = useState<any[]>([]);
  const [date, setDate] = useState<string>(startsAt.slice(0, 10) || '');
  const [view, setView] = useState<{ y: number; m: number }>(() => { const d = startsAt ? parse(startsAt.slice(0, 10)) : new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [manualEnd, setManualEnd] = useState(false);
  const [showAg, setShowAg] = useState(true);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    api('/availability').then(setAv).catch(() => {}); api('/business-hours').then(setBh).catch(() => {});
    list('/treatments').then(setTrs); list('/physiotherapists', { active: true }).then(setPhysios);
  }, []);

  // Citas del rango visible del calendario (6 semanas)
  useEffect(() => {
    const first = new Date(view.y, view.m, 1); const from = new Date(first); from.setDate(1 - ((first.getDay() + 6) % 7));
    const to = new Date(from); to.setDate(from.getDate() + 42);
    list('/appointments', { from: from.toISOString(), to: to.toISOString(), limit: 2000 }).then(setRows);
  }, [view.y, view.m]);

  const ready = !!phId && (!!tid || !!forceDur);
  const dur: number = forceDur ?? values?.treatmentId?.durationMinutes ?? trs.find((t) => t.id === tid)?.durationMinutes ?? 60;
  const step = bh.intervalMinutes || 30;
  const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
  const phName = physios.find((p) => p.id === phId)?.fullName ?? '';

  const mine = useMemo(() => rows.filter((r) => r.physiotherapistId === phId && r.id !== ownId && !['cancelled', 'no_show'].includes(r.status)), [rows, phId, ownId]);
  const byDay = useMemo(() => {
    const m = new Map<string, { s: number; e: number }[]>();
    const add = (st: string, en: string) => { const k = iso(new Date(st)); (m.get(k) ?? m.set(k, []).get(k)!).push({ s: minsOf(st), e: minsOf(en) }); };
    for (const r of mine) add(r.startsAt, r.endsAt);
    // horarios propuestos a un paciente (se reservan 6 h a la espera de su respuesta)
    for (const r of rows) { const p = r.proposal; if (p && r.id !== ownId && p.physiotherapistId === phId && ['scheduled', 'confirmed'].includes(r.status) && Date.now() - +new Date(p.createdAt) < 6 * 3600000) add(p.startsAt, p.endsAt); }
    return m;
  }, [mine, rows, phId, ownId]);
  const busyAt = (d: string, s: number, e: number) => (byDay.get(d) ?? []).some((x) => x.s < e && x.e > s);
  const startOk = (d: string, m: number) => !(d < today || (d === today && m <= nowMin)) && canWork(phId, d, m, m + dur, av, bh) && !busyAt(d, m, m + dur);
  // Franja del día: horario del spa, ampliada con el horario propio del fisioterapeuta (si atiende más tarde o más temprano)
  const span = (d: string, z: ReturnType<typeof bizDay>): [number, number] => {
    if (z.unrestricted) return [7 * 60, 21 * 60];
    let S = Math.min(...z.ranges.map((r) => r.s)), E = Math.max(...z.ranges.map((r) => r.e));
    if (phId && isConfigured(phId, av)) for (const r of workRanges(phId, d, av)) { S = Math.min(S, Math.floor(r.s / step) * step); E = Math.max(E, Math.ceil(r.e / step) * step); }
    return [S, E];
  };
  const startsOf = (d: string) => {
    const z = bizDay(d, bh); if (z.closedBy || (!z.unrestricted && !z.ranges.length)) return [];
    const [S, E] = span(d, z);
    // Además de la cuadrícula (cada 30 min), se ofrece justo al terminar otra cita y, si es hoy, desde dentro de unos minutos: así un hueco que no cae en la cuadrícula también se puede usar
    const cand = new Set<number>(); for (let m = Math.ceil(S / step) * step; m + dur <= E; m += step) cand.add(m);
    for (const b of byDay.get(d) ?? []) if (b.e >= S && b.e + dur <= E) cand.add(b.e);
    if (d === today) { const n = Math.ceil((nowMin + 1) / 5) * 5; if (n >= S && n + dur <= E) cand.add(n); }
    const out: { m: number; ok: boolean }[] = [...cand].sort((a, b) => a - b).map((m) => ({ m, ok: startOk(d, m) })); return out;
  };

  // Calendario (lunes primero)
  const grid = useMemo(() => {
    const first = new Date(view.y, view.m, 1); const from = new Date(first); from.setDate(1 - ((first.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(from); d.setDate(from.getDate() + i); return iso(d); });
  }, [view.y, view.m]);
  const stat = (d: string) => {
    if (d < today) return { kind: 'past' as const, n: 0 };
    const z = bizDay(d, bh); if (z.closedBy || (!z.unrestricted && !z.ranges.length)) return { kind: 'closed' as const, n: 0 };
    if (phId && permissionsOn(phId, d, av).some((x) => x.s <= 0 && x.e >= 1439)) return { kind: 'closed' as const, n: 0, label: 'Ausente' };
    if (!ready) return { kind: 'free' as const, n: -1 };
    const n = startsOf(d).filter((x) => x.ok).length;
    return { kind: n >= 10 ? 'many' as const : n >= 4 ? 'some' as const : 'few' as const, n };
  };

  // Franja del día
  const day = useMemo(() => {
    if (!date || !ready) return null;
    const z = bizDay(date, bh);
    if (z.closedBy) return { closed: z.closedBy } as any;
    const [S, E] = z.ranges.length || z.unrestricted ? span(date, z) : [8 * 60, 19 * 60];
    if (!z.unrestricted && !z.ranges.length) return { closed: 'El spa no atiende ese día' } as any;
    const cells: { s: number; e: number; k: 'free' | 'busy' | 'off' }[] = [];
    for (let m = S; m < E; m += step) {
      const e = Math.min(E, m + step); const past = date < today || (date === today && e <= nowMin);
      const k = busyAt(date, m, e) ? 'busy' : past || !canWork(phId, date, m, e, av, bh) ? 'off' : 'free';
      const l = cells[cells.length - 1]; if (l && l.k === k && l.e === m) l.e = e; else cells.push({ s: m, e, k });
    }
    // Lista del día: libre (verde), ocupado con su hora exacta de inicio y fin (rojo) y tramos sin atención
    const busyRaw = (byDay.get(date) ?? []).map((x) => ({ s: Math.max(x.s, S), e: Math.min(x.e, E) })).filter((x) => x.e > x.s).sort((a, b) => a.s - b.s);
    const busyM: { s: number; e: number }[] = []; for (const b of busyRaw) { const l = busyM[busyM.length - 1]; if (l && b.s <= l.e) l.e = Math.max(l.e, b.e); else busyM.push({ ...b }); }
    const ranges = [...cells.filter((c) => c.k !== 'busy').map((c) => ({ s: c.s, e: c.e, k: c.k as 'free' | 'busy' | 'off' })), ...busyM.map((b) => ({ ...b, k: 'busy' as const }))].sort((a, b) => a.s - b.s);
    const starts = startsOf(date); const ok = starts.filter((x) => x.ok);
    const freeMin = cells.filter((c) => c.k === 'free').reduce((a, c) => a + c.e - c.s, 0);
    return { S, E, cells, ranges, starts, firstOk: ok[0]?.m ?? null, okN: ok.length, freeMin };
  }, [date, phId, tid, dur, step, bh, av, byDay]); // eslint-disable-line react-hooks/exhaustive-deps

  const time = startsAt.length >= 16 && startsAt.slice(0, 10) === date ? startsAt.slice(11, 16) : '';
  const tMin = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : null;
  const endAt: string = values?.endsAt || '';
  const endMin = endAt.slice(0, 10) === date && endAt.length >= 16 ? Number(endAt.slice(11, 16).slice(0, 2)) * 60 + Number(endAt.slice(14, 16)) : tMin !== null ? tMin + dur : null;

  const pvStart = hover ?? tMin; const pvEnd = hover !== null ? hover + dur : endMin;
  const prevTid = useRef(tid);
  useEffect(() => {
    if (prevTid.current === tid) return; prevTid.current = tid;
    if (startsAt && (!tid || (tMin !== null && !startOk(date, tMin)))) { set({ startsAt: '', endsAt: '' }); setManualEnd(false); }
  }, [tid]); // eslint-disable-line
  // Si cambia la duración (se marcan/quitan tratamientos) con una hora ya elegida: el fin se recalcula, o se descarta la hora si ya no cabe
  const prevDur = useRef(dur);
  useEffect(() => {
    if (prevDur.current === dur) return; prevDur.current = dur;
    if (manualEnd || tMin === null || !startsAt) return;
    if (!startOk(date, tMin)) { set({ startsAt: '', endsAt: '' }); return; }
    set({ endsAt: values?.treatmentId?.durationMinutes ? `${date}T${toClock(tMin + dur)}` : '' });
  }, [dur]); // eslint-disable-line
  const pickDay = (d: string) => { setDate(d); const cur = startsAt.slice(0, 10); if (cur && cur !== d) set({ startsAt: '', endsAt: '' }); setManualEnd(false); };
  const pickTime = (m: number) => { set({ startsAt: `${date}T${toClock(m)}`, endsAt: values?.treatmentId?.durationMinutes ? `${date}T${toClock(m + values.treatmentId.durationMinutes)}` : '' }); setManualEnd(false); };
  const shift = (n: number) => setView((v) => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });

  return (
    <>
      <div className="slots">
        <div className="sl-cal">
          <div className="s2-h"><b><span className="s2-n">1</span>Elige el día</b></div>
          <div className="sl-nav"><button type="button" onClick={() => shift(-1)} aria-label="Mes anterior">‹</button><b>{monthName(view.y, view.m)}</b><button type="button" onClick={() => shift(1)} aria-label="Mes siguiente">›</button></div>
          <div className="sl-mo">
            {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((w, i) => <i key={i} className="sl-wd">{w}</i>)}
            {grid.map((d) => {
              const out = Number(d.slice(5, 7)) - 1 !== view.m; const s = stat(d); const dis = s.kind === 'past' || s.kind === 'closed' || !ready;
              return (
                <button type="button" key={d} disabled={dis || out} onClick={() => pickDay(d)} className={`sl-d ${s.kind}${d === date ? ' sel' : ''}${out ? ' out' : ''}${d === today ? ' today' : ''}`}>
                  <b>{Number(d.slice(8, 10))}</b><small>{out ? '' : s.kind === 'closed' ? ((s as any).label ?? 'Cerrado') : s.kind === 'past' ? '' : s.n >= 0 ? `${s.n} lib.` : ''}</small>
                </button>
              );
            })}
          </div>
          <div className="sl-lg"><span><s className="many" />Mucho (nº = horas libres)</span><span><s className="some" />Poco</span><span><s className="few" />Casi lleno</span><span><s className="closed" />Cerrado</span></div>
        </div>

        <div className="sl-day">
          {!ready ? <div className="sl-hint">Elija primero {!phId && !tid ? <>al <b>fisioterapeuta</b> y el <b>servicio</b></> : !phId ? <>al <b>fisioterapeuta</b></> : <>el <b>servicio</b> de la cita</>} para ver los espacios libres y la duración que se necesita.</div>
            : !date ? <div className="sl-hint">Pulse un día del calendario para ver los horarios libres de <b>{phName}</b>.</div>
            : day?.closed ? <><div className="s2-h"><b><span className="s2-n">2</span>Elige el horario</b><span className="s2-chip">📅 {longDay(date)}</span></div><div className="sl-hint bad">{day.closed}. Elija otro día.</div></>
            : day && (
              <>
                <div className="s2-h"><b><span className="s2-n">2</span>Elige el horario</b><span className="s2-chip">📅 {longDay(date)}</span></div>
                <div className="s2-sub"><span>{phName}</span><span className="s2-chip">⏱ Duración: {hoursTxt(dur)}</span></div>
                {day.firstOk !== null && <div className="s2-next">✓ Próximo horario disponible: <b>{t12(day.firstOk)}</b></div>}
                <div className="s2-cnt"><b>Horarios disponibles</b><span>{day.okN}</span></div>
                <small className="muted">Solo se muestran las horas donde cabe toda la cita ({dur} min).</small>
                {day.okN ? ([['☀ Mañana', (x: any) => x.m < 720], ['☾ Tarde', (x: any) => x.m >= 720]] as [string, (x: any) => boolean][]).map(([lbl, f]) => { const arr = day.starts.filter((x: any) => x.ok && f(x)); return arr.length ? (
                  <div key={lbl} className="s2-g"><div className="s2-gl">{lbl}</div>
                    <div className="sl-chs">{arr.map((x: any) => <button type="button" key={x.m} className={`sl-ch${tMin === x.m ? ' on' : ''}${tMin !== null && endMin !== null && x.m > tMin && x.m < endMin ? ' used' : ''}`} title={tMin !== null && endMin !== null && x.m > tMin && x.m < endMin ? 'Este horario lo ocupa su cita' : undefined} onMouseEnter={() => setHover(x.m)} onMouseLeave={() => setHover(null)} onClick={() => pickTime(x.m)}>{t12(x.m)}</button>)}</div>
                  </div>) : null; })
                  : <div className="sl-hint bad">No quedan horas libres ese día para {dur} min. Pruebe otro día.</div>}
                <button type="button" className="s2-ag" onClick={() => setShowAg((x) => !x)} aria-expanded={showAg}>📋 Ver agenda del día {showAg ? '▴' : '▾'}</button>
                {showAg && (
                  <>
                    <div className="sl-bar">
                      {day.cells.map((c: any, i: number) => <div key={i} className={`sl-sg ${c.k}`} style={{ left: `${((c.s - day.S) / (day.E - day.S)) * 100}%`, width: `${((c.e - c.s) / (day.E - day.S)) * 100}%` }}>{c.k === 'busy' && c.e - c.s >= 60 ? 'Ocup.' : ''}</div>)}
                      {pvStart !== null && pvEnd !== null && <div className={`sl-pick${hover !== null && hover !== tMin ? ' ghost' : ''}`} style={{ left: `${((pvStart - day.S) / (day.E - day.S)) * 100}%`, width: `${((Math.min(pvEnd, day.E) - pvStart) / (day.E - day.S)) * 100}%` }}>{(pvEnd - pvStart) / (day.E - day.S) > 0.14 ? `${toClock(pvStart)}–${toClock(pvEnd)}` : toClock(pvStart)}</div>}
                    </div>
                    <div className="sl-ticks">{Array.from({ length: Math.floor(day.E / 60) - Math.ceil(day.S / 60) + 1 }, (_, i) => Math.ceil(day.S / 60) + i).map((h) => <b key={h} style={{ left: `${((h * 60 - day.S) / (day.E - day.S)) * 100}%` }}>{pad(h)}</b>)}</div>
                    <ul className="sl-rg" aria-label="Disponibilidad del día">
                      {day.ranges.map((r: any, i: number) => <li key={i} className={r.k}><s />{t12(r.s)} – {t12(r.e)}<em>{r.k === 'free' ? 'Disponible' : r.k === 'busy' ? `Ocupado hasta las ${t12(r.e)}` : date === today && r.e <= nowMin + step ? 'Ya pasó' : 'No atiende / pausa'}</em></li>)}
                    </ul>
                    <div className="sl-lg"><span><s className="free" />Libre</span><span><s className="busy" />Ocupado</span><span><s className="off" />No atiende / pausa</span></div>
                  </>
                )}
              </>
            )}
        </div>
      </div>

      {ready && tMin !== null && endMin !== null && date && (
        <div className="s2-sel"><div><small>Tu selección</small><b>{longDay(date)} · {t12(tMin)} – {t12(endMin)}</b><small>{phName ? `${phName} · ` : ''}cita de {hoursTxt(endMin - tMin)}</small></div>
          <button type="button" onClick={() => setManualEnd((x) => !x)}>{manualEnd ? 'Usar duración del servicio' : 'Cambiar fin'}</button></div>
      )}
      {manualEnd && tMin !== null && (
        <div className="sl-end"><label className="f">Hora de fin</label><input className="input" type="time" step={step * 60} value={endAt.slice(11, 16) || toClock(tMin + dur)} onChange={(e) => set({ endsAt: e.target.value ? `${date}T${e.target.value}` : '' })} /></div>
      )}
    </>
  );
}
