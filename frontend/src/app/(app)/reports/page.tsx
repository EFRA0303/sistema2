'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Empty, Err } from '@/components/ui';
import { fmtDate, money } from '@/lib/format';
import { Select } from '@/components/Select';

const REPORTS: [string, string, boolean][] = [
  ['patients', 'Pacientes registrados', true], ['patient-status', 'Pacientes activos / inactivos', false], ['evolution', 'Evolución de pacientes (medidas)', true],
  ['sessions', 'Historial de sesiones', true], ['treatments', 'Historial de tratamientos', true], ['photos', 'Fotografías de evolución', true],
  ['physios', 'Rendimiento de fisioterapeutas', true], ['top-treatments', 'Tratamientos más solicitados', true], ['inventory', 'Inventario crítico', false], ['income', 'Ingresos por recibos de pago', true],
];
const cell = (v: any) => (v == null ? '—' : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && v.length === 10 ? fmtDate(v) : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? fmtDate(v) : String(v));

export default function ReportsPage() {
  const [name, setName] = useState('patients'); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [res, setRes] = useState<any>(); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const usesDates = REPORTS.find((r) => r[0] === name)![2];
  async function run() {
    setBusy(true); setErr('');
    try { setRes(await api(`/reports/${name}`, { query: { from: usesDates ? from : undefined, to: usesDates ? to : undefined } })); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  function csv() {
    const lines = [res.columns.map((c: any) => c.label).join(';'), ...res.rows.map((r: any) => res.columns.map((c: any) => `"${String(r[c.key] ?? '').replace(/"/g, '""')}"`).join(';'))];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = `reporte-${name}.csv`; a.click();
  }
  const total = res && name === 'income' ? res.rows.reduce((a: number, r: any) => a + Number(r.amount), 0) : null;
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Reportes</h1><p>Pacientes, evolución, sesiones, rendimiento, inventario e ingresos</p></div></div>
      <div className="card no-print row wrap">
        <Select className="input" style={{ width: 300 }} value={name} onChange={(e) => { setName(e.target.value); setRes(undefined); }}>{REPORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        {usesDates && <><label className="small muted">Desde</label><input className="input" style={{ width: 160 }} type="date" value={from} onChange={(e) => setFrom(e.target.value)} /><label className="small muted">Hasta</label><input className="input" style={{ width: 160 }} type="date" value={to} onChange={(e) => setTo(e.target.value)} /></>}
        <button className="btn primary" onClick={run} disabled={busy}>{busy ? 'Generando…' : 'Generar reporte'}</button>
        {res && <><button className="btn" onClick={csv}>Exportar CSV</button><button className="btn" onClick={() => window.print()}>Imprimir</button></>}
      </div>
      <Err msg={err} />
      {res && (
        <div className="card"><div className="row between"><h2>{res.title}</h2><span className="muted small">{res.rows.length} registros</span></div>
          {total !== null && <p><b>Total cobrado: {money(total)}</b></p>}
          <div className="table-wrap" style={{ marginTop: 10 }}><table className="t"><thead><tr>{res.columns.map((c: any) => <th key={c.key}>{c.label}</th>)}</tr></thead>
            <tbody>{res.rows.map((r: any, i: number) => <tr key={i}>{res.columns.map((c: any) => <td key={c.key} className={c.type === 'money' ? 'right' : ''}>{c.type === 'money' ? money(r[c.key]) : cell(r[c.key])}</td>)}</tr>)}</tbody></table>
            {!res.rows.length && <Empty>Sin datos para el período seleccionado</Empty>}</div></div>
      )}
    </div>
  );
}
