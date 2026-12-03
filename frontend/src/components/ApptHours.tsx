'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { EMPTY_AV, EMPTY_BH, WEEK, bizDay, canWork, bizOpen, coversBeyond, dayLabel, isConfigured, toClock, toMin, type AvData, type BH } from '@/lib/availability';

let cache: Promise<{ bh: BH; av: AvData }> | null = null;
const load = () => (cache ??= Promise.all([api('/business-hours').catch(() => EMPTY_BH), api('/availability').catch(() => EMPTY_AV)]).then(([bh, av]) => ({ bh, av })).catch(() => { cache = null; return { bh: EMPTY_BH, av: EMPTY_AV }; }));
const txt = (r: { s: number; e: number }[]) => r.map((x) => `${toClock(x.s)}–${toClock(x.e)}`).join(' · ');

/** Aviso bajo el formulario de cita: horario de atención del spa (y del fisioterapeuta) para la fecha elegida. */
export function ApptHours({ values }: { values: any }) {
  const [d, setD] = useState<{ bh: BH; av: AvData }>({ bh: EMPTY_BH, av: EMPTY_AV });
  useEffect(() => { cache = null; load().then(setD); }, []);
  const { bh, av } = d; if (!bh.configured) return null;
  const start: string = values?.startsAt || '', end: string = values?.endsAt || '';
  const date = start.slice(0, 10), physio: string = values?.physiotherapistId || '';

  if (!date) {
    const days = WEEK.map((w) => ({ short: w.short, t: txt(bh.weekly.filter((x) => x.weekday === w.d).map((x) => ({ s: toMin(x.start), e: toMin(x.end) })).sort((a, b) => a.s - b.s)) || 'cerrado' }));
    const groups: { from: string; to: string; t: string }[] = [];
    days.forEach((x) => { const l = groups[groups.length - 1]; if (l && l.t === x.t) l.to = x.short; else groups.push({ from: x.short, to: x.short, t: x.t }); });
    return <div className="ap-hours"><b>Horario de atención del spa</b><span>{groups.map((g) => `${g.from === g.to ? g.from : `${g.from}–${g.to}`} ${g.t}`).join(' · ')}</span></div>;
  }
  const z = bizDay(date, bh);
  if (z.closedBy) return <div className="ap-hours ap-bad"><b>El spa no atiende esa fecha</b><span>{z.closedBy}. Elige otro día.</span></div>;
  const from = start.length >= 16 ? toMin(start.slice(11, 16)) : null;
  const to = end.slice(0, 10) === date && end.length >= 16 ? toMin(end.slice(11, 16)) : from === null ? null : from + 1;
  const outside = from !== null && to !== null && !bizOpen(date, from, to, bh) && !(physio && coversBeyond(physio, date, from, to, av, bh));
  const physioOff = !outside && from !== null && to !== null && physio && !canWork(physio, date, from, to, av, bh);
  return (
    <div className={`ap-hours${outside || physioOff ? ' ap-warn' : ''}`}>
      <b>Horario de atención ese día{z.special ? ` · ${z.special}` : ''}</b><span>{txt(z.ranges) || '—'}</span>
      {physio && isConfigured(physio, av) && <small>Fisioterapeuta: {dayLabel(physio, date, av)}</small>}
      {outside && <em>La hora elegida queda fuera del horario de atención del spa.</em>}
      {physioOff && <em>El fisioterapeuta no atiende en ese horario (turno, pausa o permiso).</em>}
    </div>
  );
}
