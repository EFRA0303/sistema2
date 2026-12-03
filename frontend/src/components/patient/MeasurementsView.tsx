'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, todayStr } from '@/lib/format';
import { FormModal } from '../CrudTable';
import { Empty, Err } from '../ui';
import { Select } from '@/components/Select';
import { Icon } from '@/components/Icon';

type Met = { k: string; label: string; short: string; unit: string; color: string };
const MET: Met[] = [
  { k: 'weight', label: 'Peso', short: 'Peso (kg)', unit: 'kg', color: '#2dd4bf' }, { k: 'bmi', label: 'IMC', short: 'IMC', unit: '', color: '#f59e0b' },
  { k: 'waist', label: 'Cintura', short: 'Cintura (cm)', unit: 'cm', color: '#3b82f6' }, { k: 'abdomen', label: 'Abdomen', short: 'Abdomen (cm)', unit: 'cm', color: '#ef4444' },
  { k: 'hip', label: 'Cadera', short: 'Cadera (cm)', unit: 'cm', color: '#a78bfa' }, { k: 'arms', label: 'Brazos', short: 'Brazos (cm)', unit: 'cm', color: '#84cc16' },
  { k: 'legs', label: 'Piernas', short: 'Piernas (cm)', unit: 'cm', color: '#fb923c' },
];
const n2 = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
const sg = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + n2(Math.abs(v));
const val = (r: any, k: string) => (MET.some((m) => m.k === k) ? (r[k] == null ? null : Number(r[k])) : r.extra?.[k] == null ? null : Number(r.extra[k]));
const FIELDS: any[] = [
  { name: 'measuredOn', label: 'Fecha', type: 'date', default: todayStr(), required: true },
  { name: 'weight', label: 'Peso (kg)', type: 'number', step: '0.01' }, { name: 'height', label: 'Talla (cm)', type: 'number', step: '0.1', help: 'El IMC se calcula automáticamente' },
  { name: 'waist', label: 'Cintura (cm)', type: 'number', step: '0.1' }, { name: 'abdomen', label: 'Abdomen (cm)', type: 'number', step: '0.1' },
  { name: 'hip', label: 'Cadera (cm)', type: 'number', step: '0.1' }, { name: 'arms', label: 'Brazos (cm)', type: 'number', step: '0.1' }, { name: 'legs', label: 'Piernas (cm)', type: 'number', step: '0.1' },
  { name: 'extraText', label: 'Otras medidas', full: true, placeholder: 'Muslo: 55, Pantorrilla: 36', help: 'Formato nombre: valor, separadas por coma' },
  { name: 'notes', label: 'Notas', type: 'textarea' },
];
function withExtra(d: any) {
  const { extraText, ...rest } = d;
  const extra: Record<string, number> = {};
  String(extraText ?? '').split(',').forEach((p) => { const [k, v] = p.split(':'); if (k && v && !isNaN(Number(v))) extra[k.trim()] = Number(v); });
  return { ...rest, extra };
}

type G = { key: string; id: string; name: string; code: string | null; rows: any[]; start: string; end: string | null; finished: boolean };

export function MeasurementsView({ patientId, reload }: { patientId: string; reload: () => void }) {
  const { can } = useAuth();
  const [ms, setMs] = useState<any[]>([]); const [pts, setPts] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [err, setErr] = useState('');
  const [sel, setSel] = useState(''); const [pick, setPick] = useState<string>(''); const [shown, setShown] = useState<string[]>(['weight']); const [edit, setEdit] = useState<any>(undefined);
  const load = () => Promise.all([api('/measurements', { query: { patientId, limit: 500 } }), api('/patient-treatments', { query: { patientId, limit: 500 } })])
    .then(([a, b]) => { setMs([...a.data].sort((x: any, y: any) => String(x.measuredOn).localeCompare(String(y.measuredOn)) || String(x.createdAt).localeCompare(String(y.createdAt)))); setPts(b.data); })
    .catch((e) => setErr(e.message)).finally(() => setLoading(false));
  useEffect(() => { load(); }, [patientId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Compras del paciente (misma numeración de ID que en Tratamientos); las anuladas no cuentan
  const groups: G[] = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const r of pts) { const k = r.saleNoteId ?? `pt:${r.id}`; m.set(k, [...(m.get(k) ?? []), r]); }
    const list = [...m.entries()].map(([key, rows]) => {
      const f = rows[0]; const pk = rows.find((r) => r.package)?.package;
      const ex = rows.map((r) => r.expiresAt).filter(Boolean).sort();
      return { key, id: '', name: pk ? (pk.custom ? String(pk.name).split(' · ')[0] : pk.name) : f.treatment?.name ?? 'Tratamiento', code: pk?.code ?? f.treatment?.code ?? null, rows, start: String(rows.map((r) => r.startDate).sort()[0] ?? '').slice(0, 10), end: ex.length ? String(ex[ex.length - 1]).slice(0, 10) : null, finished: rows.every((r) => r.status === 'finished' || r.usedSessions >= r.totalSessions) };
    }).sort((a, b) => a.start.localeCompare(b.start) || a.key.localeCompare(b.key));
    return list.map((g, i) => ({ ...g, id: String(i + 1).padStart(3, '0') })).map((g) => ({ ...g, rows: g.rows.filter((r) => r.status !== 'cancelled') })).filter((g) => g.rows.length).reverse();
  }, [pts]);

  // Selección inicial: la compra vigente más reciente; si no hay, todo el historial
  useEffect(() => { if (!loading && !sel) setSel((groups.find((g) => !g.finished) ?? null)?.key ?? 'all'); }, [loading, groups, sel]);
  const cur = groups.find((g) => g.key === sel) ?? null;

  // Controles de la compra: los registrados desde que inició (hasta su vencimiento) + el último previo como «Inicial»
  const ctrls = useMemo(() => {
    if (!cur) return ms.map((r, i) => ({ r, tag: i === 0 ? 'Inicial' : i === ms.length - 1 ? 'Último control' : 'Seguimiento', sub: i === 0 ? 'Primer control' : '' }));
    const inWin = ms.filter((r) => r.measuredOn >= cur.start && (!cur.end || r.measuredOn <= cur.end));
    const before = [...ms].filter((r) => r.measuredOn < cur.start && (new Date(cur.start).getTime() - new Date(r.measuredOn).getTime()) / 86400000 <= 30).pop();
    const list = before ? [before, ...inWin] : inWin;
    return list.map((r, i) => ({ r, tag: i === 0 ? 'Inicial' : i === list.length - 1 ? 'Último control' : 'Seguimiento', sub: i === 0 ? (before ? 'Antes de iniciar' : 'Primer control') : '' }));
  }, [ms, cur]);
  useEffect(() => { setPick(''); }, [sel]);
  const selId = ctrls.find((c) => c.r.id === pick)?.r.id ?? ctrls[ctrls.length - 1]?.r.id;
  const si = ctrls.findIndex((c) => c.r.id === selId); const selC = ctrls[si]?.r; const prevC = si > 0 ? ctrls[si - 1].r : null; const first = ctrls[0]?.r; const last = ctrls[ctrls.length - 1]?.r;
  const primary = MET.find((m) => shown.includes(m.k)) ?? MET[0];

  // Gráfico (posición en el tiempo)
  const W = 700, H = 250, pd = { l: 46, r: 22, t: 24, b: 30 };
  const series = MET.filter((m) => shown.includes(m.k));
  const allV = series.flatMap((s) => ctrls.map((c) => val(c.r, s.k))).filter((v): v is number => v != null);
  let lo = allV.length ? Math.min(...allV) : 0, hi = allV.length ? Math.max(...allV) : 1; if (lo === hi) { lo -= 1; hi += 1; } const sp = hi - lo; lo -= sp * 0.15; hi += sp * 0.15;
  const t0 = ctrls.length ? new Date(ctrls[0].r.measuredOn).getTime() : 0; const t1 = ctrls.length ? new Date(ctrls[ctrls.length - 1].r.measuredOn).getTime() : 1;
  const X = (i: number) => (ctrls.length === 1 || t1 === t0 ? (pd.l + (W - pd.r)) / 2 + (ctrls.length > 1 ? (i - (ctrls.length - 1) / 2) * 60 : 0) : pd.l + ((new Date(ctrls[i].r.measuredOn).getTime() - t0) / (t1 - t0)) * (W - pd.l - pd.r));
  const Y = (v: number) => pd.t + (1 - (v - lo) / (hi - lo)) * (H - pd.t - pd.b);
  const ticks = [0, 1, 2, 3].map((i) => lo + ((hi - lo) * i) / 3);

  const fP = first ? val(first, primary.k) : null; const lP = last ? val(last, primary.k) : null; const sP = selC ? val(selC, primary.k) : null; const prevV = [...ctrls.slice(0, Math.max(si, 0))].reverse().find((c) => val(c.r, primary.k) != null)?.r ?? null; const pP = prevV ? val(prevV, primary.k) : null;
  const rowsT = [...MET.map((m) => ({ k: m.k, label: m.label, unit: m.unit })), ...Object.keys({ ...(first?.extra ?? {}), ...(selC?.extra ?? {}) }).map((k) => ({ k, label: k, unit: 'cm' }))]
    .filter((m) => first && selC && val(first, m.k) != null && val(selC, m.k) != null);
  const unit = (u: string) => (u ? ' ' + u : '');
  const dcol = (d: number) => (d > 0 ? 'var(--warn)' : 'var(--brand)');

  async function del(r: any) { if (!confirm('¿Eliminar este control de medidas?')) return; try { await api(`/measurements/${r.id}`, { method: 'DELETE' }); await load(); reload(); } catch (e: any) { setErr(e.message); } }
  const save = async (d: any) => { const body = withExtra(d); if (edit?.id) await api(`/measurements/${edit.id}`, { method: 'PATCH', body }); else await api('/measurements', { method: 'POST', body: { ...body, patientId } }); await load(); reload(); };

  if (loading) return <div className="empty">Cargando…</div>;
  return (
    <div className="mv">
      <div className="row between wrap" style={{ gap: 10 }}><h2 style={{ margin: 0 }}>Medidas y evolución</h2>{can('measurements', 'create') && <button className="btn primary" onClick={() => setEdit(null)}>+ Nuevo control</button>}</div>
      <Err msg={err} />
      <div className="mv-sel"><label className="f" style={{ margin: 0 }}>Paquete o tratamiento suelto</label>
        <Select className="input" value={sel || 'all'} onChange={(e) => setSel(e.target.value)}>
          <option value="all">Todo el historial</option>
          {groups.map((g) => <option key={g.key} value={g.key}>{g.name} · ID {g.id}{g.finished ? ' · Finalizado' : ''}</option>)}
        </Select>
        <span className="muted small">{cur ? `${cur.rows.length} ${cur.rows.length === 1 ? 'tratamiento' : 'tratamientos'}${cur.code ? ' · ' + cur.code : ''} · desde ${fmtDate(cur.start)}` : 'Todos los controles del paciente'}</span></div>
      {!ctrls.length ? <div className="card"><Empty>{cur ? 'Aún no hay controles de medidas desde que inició este paquete.' : 'Aún no hay medidas registradas.'}</Empty></div> : (<>
        <div className="mv-grid">
          <aside className="card mv-ctl">
            <div className="row between"><h3 style={{ margin: 0 }}>Controles</h3><span className="tr-count">{ctrls.length}</span></div>
            <div className="mv-list">{ctrls.map((c) => (
              <button type="button" key={c.r.id} className={'mv-it' + (c.r.id === selId ? ' on' : '')} onClick={() => setPick(c.r.id)}>
                <b><i />{c.tag}</b><span>{fmtDate(c.r.measuredOn)}</span>{c.sub && <small>{c.sub}</small>}
              </button>))}</div>
            <button type="button" className="mv-ph" onClick={() => window.dispatchEvent(new CustomEvent('patient-tab', { detail: 'photos' }))}><Icon name="image" size={16} /> Ver fotografías <span>›</span></button>
          </aside>
          <section className="card mv-chart">
            <h3 style={{ margin: 0 }}>Gráfico de evolución</h3>
            <div className="mv-met">{MET.map((m) => (
              <label key={m.k} className={shown.includes(m.k) ? 'on' : ''}><input type="checkbox" checked={shown.includes(m.k)} onChange={(e) => setShown((s) => { const n = e.target.checked ? [...s, m.k] : s.filter((x) => x !== m.k); return n.length ? n : s; })} /><i style={{ background: m.color }} />{m.label}</label>))}</div>
            <div className="mv-stats">
              <div><small>Inicial</small><b>{fP != null ? n2(fP) + unit(primary.unit) : '—'}</b><span>{first ? fmtDate(first.measuredOn) : ''}</span></div>
              <div><small>Último control</small><b>{lP != null ? n2(lP) + unit(primary.unit) : '—'}</b><span>{last ? fmtDate(last.measuredOn) : ''}</span></div>
              <div className="hl"><small>Cambio desde el inicio</small><b style={{ color: fP != null && lP != null ? dcol(lP - fP) : undefined }}>{fP != null && lP != null && ctrls.length > 1 ? sg(lP - fP) + unit(primary.unit) : '—'}</b></div>
            </div>
            <div className="mv-svg">
              <div className="row between small" style={{ padding: '2px 6px' }}><b>{primary.short}{series.length > 1 ? ' y otras' : ''}</b><span className="muted">{series.length === 1 ? '● ' + primary.label + ' registrado' : series.map((s) => s.label).join(' · ')}</span></div>
              <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Gráfico de evolución de medidas">
                <defs><linearGradient id="mvg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={primary.color} stopOpacity=".28" /><stop offset="1" stopColor={primary.color} stopOpacity="0" /></linearGradient></defs>
                {ticks.map((t, i) => <g key={i}><line x1={pd.l} x2={W - pd.r} y1={Y(t)} y2={Y(t)} style={{ stroke: 'var(--line)' }} /><text x={pd.l - 8} y={Y(t) + 4} fontSize="11" textAnchor="end" style={{ fill: 'var(--muted)' }}>{Math.round(t * 10) / 10}</text></g>)}
                {ctrls.map((c, i) => <text key={c.r.id} x={X(i)} y={H - 8} fontSize="11" textAnchor="middle" style={{ fill: c.r.id === selId ? 'var(--brand)' : 'var(--muted)', fontWeight: c.r.id === selId ? 700 : 400 }}>{fmtDate(c.r.measuredOn).slice(0, 5)}</text>)}
                {selC && <line x1={X(si)} x2={X(si)} y1={pd.t} y2={H - pd.b} strokeDasharray="3 4" style={{ stroke: 'var(--brand)', opacity: .6 }} />}
                {series.map((s) => {
                  const pts = ctrls.map((c, i) => { const v = val(c.r, s.k); return v == null ? null : ([X(i), Y(v), v, c.r.id] as const); });
                  const ok = pts.filter(Boolean) as (readonly [number, number, number, string])[];
                  const d = ok.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
                  return (<g key={s.k}>
                    {series.length === 1 && ok.length > 1 && <path d={`${d} L${ok[ok.length - 1][0]},${H - pd.b} L${ok[0][0]},${H - pd.b} Z`} fill="url(#mvg)" />}
                    <path d={d} fill="none" stroke={s.color} strokeWidth="2.6" strokeLinejoin="round" />
                    {ok.map((p) => <circle key={p[3]} cx={p[0]} cy={p[1]} r={p[3] === selId ? 6.5 : 4.5} strokeWidth="2.4" style={{ stroke: s.color, fill: p[3] === selId ? s.color : 'var(--surface)' }} />)}
                    {series.length === 1 && ok.filter((p, i) => i === 0 || i === ok.length - 1 || p[3] === selId).map((p) => <g key={'l' + p[3]}><rect x={Math.min(Math.max(p[0] - 32, pd.l), W - pd.r - 64)} y={p[1] - 32} width="64" height="20" rx="6" style={{ fill: 'var(--surface-soft, var(--surface))', stroke: s.color, opacity: .97 }} /><text x={Math.min(Math.max(p[0], pd.l + 32), W - pd.r - 32)} y={p[1] - 18} fontSize="11.5" fontWeight="700" textAnchor="middle" style={{ fill: 'var(--ink)' }}>{n2(p[2])}{unit(s.unit)}</text></g>)}
                  </g>);
                })}
                {ctrls.map((c, i) => <circle key={'h' + c.r.id} cx={X(i)} cy={(pd.t + H - pd.b) / 2} r="0" />)}
                {ctrls.map((c, i) => <rect key={'k' + c.r.id} x={X(i) - 22} y={pd.t - 8} width="44" height={H - pd.t - pd.b + 8} fill="transparent" style={{ cursor: 'pointer' }} role="button" aria-label={`Abrir control del ${fmtDate(c.r.measuredOn)}`} onClick={() => setPick(c.r.id)} />)}
              </svg>
            </div>
            <div className="row between wrap small" style={{ gap: 6 }}>
              <span>{prevV && sP != null && pP != null ? <>Desde el control anterior ({fmtDate(prevV.measuredOn).slice(0, 5)}) <b style={{ color: dcol(sP - pP), marginLeft: 8 }}>{sg(sP - pP)}{unit(primary.unit)}</b></> : <span className="muted">{si <= 0 ? 'Es el primer control: no hay uno anterior para comparar.' : sP == null ? `Este control no tiene ${primary.label.toLowerCase()}.` : `No hay un control anterior con ${primary.label.toLowerCase()}.`}</span>}</span>
              <span className="muted">Selecciona un punto para abrir su control</span>
            </div>
          </section>
        </div>
        <section className="card mv-tbl">
          <div className="row between wrap" style={{ gap: 8 }}><h3 style={{ margin: 0 }}>Medidas del control</h3>
            {selC && <div className="row" style={{ gap: 8 }}>{can('measurements', 'edit') && <button className="btn sm" onClick={() => setEdit({ ...selC, extraText: Object.entries(selC.extra ?? {}).map(([k, v]) => `${k}: ${v}`).join(', ') })}>Editar</button>}{can('measurements', 'delete') && <button className="btn sm" style={{ color: 'var(--bad)' }} onClick={() => del(selC)}>Eliminar</button>}</div>}</div>
          {rowsT.length ? <div className="table-wrap"><table className="t"><thead><tr><th>Medida</th><th className="right">Inicial<small>{first ? fmtDate(first.measuredOn) : ''}</small></th><th className="right">Control seleccionado<small>{selC ? fmtDate(selC.measuredOn) : ''}</small></th><th className="right">Cambio<small>Desde el inicio</small></th></tr></thead>
            <tbody>{rowsT.map((m) => { const a = val(first, m.k)!, b = val(selC, m.k)!; const d = Math.round((b - a) * 100) / 100; return <tr key={m.k}><td>{m.label}</td><td className="right">{n2(a)}{unit(m.unit)}</td><td className="right">{n2(b)}{unit(m.unit)}</td><td className="right" style={{ color: dcol(d), fontWeight: 700 }}>{si === 0 ? '—' : sg(d) + unit(m.unit)}</td></tr>; })}</tbody></table></div>
            : <div className="muted small">Este control no tiene medidas para comparar con el inicial.</div>}
          {selC?.notes && <div className="small muted">Notas: {selC.notes}</div>}
        </section>
      </>)}
      {edit !== undefined && <FormModal title={edit ? 'Editar control' : 'Nuevo control'} fields={FIELDS} initial={edit ?? undefined} onSubmit={save} onClose={() => setEdit(undefined)} />}
    </div>
  );
}
