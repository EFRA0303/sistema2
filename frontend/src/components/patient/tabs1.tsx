'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { L, fmtDate, fmtDateTime, opts, todayStr } from '@/lib/format';
import { PATIENT_FIELDS, PHYSIO_FIELD } from '@/lib/patientFields';
import { CrudTable, FormModal, FieldDef } from '../CrudTable';
import { Empty, Err, LineChart, Modal, Pill, Progress } from '../ui';

export interface TabProps { patientId: string; data: any; reload: () => void }

/* ───── Resumen ───── */
export function OverviewTab({ patientId, data, reload }: TabProps) {
  const { can } = useAuth();
  const [edit, setEdit] = useState(false);
  const p = data.patient;
  const first = data.firstMeasurement, last = data.latestMeasurement;
  const delta = (k: string) => (first && last && first.id !== last.id && first[k] != null && last[k] != null ? Math.round((last[k] - first[k]) * 10) / 10 : null);
  const metrics: [string, string, string][] = [['weight', 'Peso', 'kg'], ['waist', 'Cintura', 'cm'], ['abdomen', 'Abdomen', 'cm'], ['hip', 'Cadera', 'cm']];
  return (
    <div className="grid g2" style={{ alignItems: 'start' }}>
      <div className="stack">
        <div className="card">
          <div className="row between"><h3>Datos personales</h3>{can('patients', 'edit') && <button className="btn sm no-print" onClick={() => setEdit(true)}>Editar</button>}</div>
          <dl className="dl">
            <dt>Documento</dt><dd>{p.documentId || '—'}</dd><dt>Nacimiento</dt><dd>{fmtDate(p.birthDate)}</dd>
            <dt>Teléfono</dt><dd>{p.phone || '—'}</dd><dt>Correo</dt><dd>{p.email || '—'}</dd>
            <dt>Ocupación</dt><dd>{p.occupation || '—'}</dd><dt>Dirección</dt><dd>{p.address || '—'}</dd>
            <dt>Registrado</dt><dd>{fmtDate(p.createdAt)}</dd><dt>Observaciones</dt><dd>{p.generalNotes || '—'}</dd>
          </dl>
        </div>
        <div className="card"><h3>Contactos de emergencia</h3>
          <CrudTable endpoint="emergency-contacts" module="patients" noun="contacto" addLabel="Agregar contacto" allowDelete query={{ patientId }} fixed={{ patientId }} onChange={reload}
            fields={[{ name: 'name', label: 'Nombre', required: true }, { name: 'relationship', label: 'Parentesco' }, { name: 'phone', label: 'Teléfono', required: true }, { name: 'email', label: 'Correo', type: 'email' }]}
            columns={[{ key: 'name', label: 'Nombre' }, { key: 'relationship', label: 'Parentesco' }, { key: 'phone', label: 'Teléfono' }]} emptyText="Sin contactos registrados" />
        </div>
      </div>
      <div className="stack">
        <div className="card"><h3>Tratamientos</h3>
          {!data.treatments.length && <Empty>Aún no adquirió tratamientos</Empty>}
          {data.treatments.map((t: any) => (
            <div key={t.id} style={{ marginBottom: 12 }}>
              <div className="row between"><b>{t.treatment.name}</b><Pill value={t.status} label={L.treatment[t.status]} /></div>
              <Progress value={t.usedSessions} max={t.totalSessions} />
              <div className="small muted">{t.usedSessions}/{t.totalSessions} sesiones · quedan {t.totalSessions - t.usedSessions}{t.package ? ` · ${t.package.name}` : ''}{t.expiresAt ? ` · vence ${fmtDate(t.expiresAt)}` : ''}</div>
            </div>
          ))}
        </div>
        <div className="card"><h3>Evolución de medidas</h3>
          {!last ? <Empty>Sin medidas registradas</Empty> : (
            <div className="grid g2">
              {metrics.map(([k, label, unit]) => {
                const d = delta(k);
                return (
                  <div key={k}><div className="small muted">{label}</div>
                    <div style={{ fontSize: 20, fontFamily: 'Georgia' }}>{last[k] ?? '—'} <span className="small muted">{unit}</span></div>
                    {d !== null && <div className="small" style={{ color: d <= 0 ? 'var(--ok)' : 'var(--bad)' }}>{d > 0 ? '+' : ''}{d} {unit} desde el inicio</div>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="card"><h3>Última sesión y valoración</h3>
          {data.lastSession ? <p style={{ margin: '0 0 8px' }}><b>{data.lastSession.treatment?.name}</b> · {fmtDateTime(data.lastSession.sessionAt)}<br /><span className="small muted">{data.lastSession.physiotherapist?.fullName} — {data.lastSession.evolution || data.lastSession.observations}</span></p> : <p className="muted">Sin sesiones</p>}
          {data.lastAssessment ? <p style={{ margin: 0 }}><b>Valoración {L.assessment[data.lastAssessment.type]?.toLowerCase()}</b> · {fmtDate(data.lastAssessment.assessedOn)}<br /><span className="small muted">{data.lastAssessment.diagnosis}</span></p> : <p className="muted">Sin valoraciones</p>}
        </div>
      </div>
      {edit && <FormModal title="Editar datos del paciente" fields={PATIENT_FIELDS} initial={p} onSubmit={async (b) => { await api(`/patients/${patientId}`, { method: 'PATCH', body: b }); reload(); }} onClose={() => setEdit(false)} />}
    </div>
  );
}

/* ───── Historial clínico ───── */
const RECORD: FieldDef[] = [
  { name: 'history', label: 'Antecedentes médicos', type: 'textarea' },
  { name: 'chronicConditions', label: 'Enfermedades crónicas', type: 'textarea' },
  { name: 'surgeries', label: 'Cirugías previas', type: 'textarea' },
  { name: 'allergies', label: 'Alergias', type: 'textarea' },
  { name: 'medications', label: 'Medicamentos actuales', type: 'textarea' },
  { name: 'contraindications', label: 'Contraindicaciones', type: 'textarea' },
  { name: 'bloodType', label: 'Grupo sanguíneo' },
  { name: 'observations', label: 'Observaciones clínicas', type: 'textarea' },
];
export function ClinicalTab({ patientId, reload }: TabProps) {
  const { can } = useAuth();
  const [rec, setRec] = useState<any>();
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { api(`/patients/${patientId}/medical-record`).then(setRec); }, [patientId]);
  if (!rec) return <Empty>Cargando…</Empty>;
  const editable = can('patients', 'edit');
  async function save() {
    setBusy(true); setErr(''); setMsg('');
    try { const b: any = {}; RECORD.forEach((f) => (b[f.name] = rec[f.name] ?? null)); await api(`/patients/${patientId}/medical-record`, { method: 'PUT', body: b }); setMsg('Historial guardado'); reload(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="card">
      <h3>Antecedentes, alergias y contraindicaciones</h3>
      <div className="form">
        {RECORD.map((f) => (
          <div key={f.name} className={f.type === 'textarea' ? 'full' : ''}>
            <label className="f">{f.label}</label>
            {f.type === 'textarea'
              ? <textarea className="input" disabled={!editable} value={rec[f.name] ?? ''} onChange={(e) => setRec({ ...rec, [f.name]: e.target.value })} />
              : <input className="input" disabled={!editable} value={rec[f.name] ?? ''} onChange={(e) => setRec({ ...rec, [f.name]: e.target.value })} />}
          </div>
        ))}
      </div>
      <Err msg={err} />{msg && <div className="okmsg">{msg}</div>}
      {editable && <div className="no-print" style={{ marginTop: 14 }}><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar historial'}</button></div>}
    </div>
  );
}

/* ───── Valoraciones ───── */
const AFIELDS: [string, string][] = [['type', 'Tipo'], ['assessedOn', 'Fecha'], ['diagnosis', 'Diagnóstico estético'], ['goals', 'Objetivos'], ['results', 'Resultados / seguimiento'], ['recommendations', 'Recomendaciones'], ['nextReviewDate', 'Próxima revisión']];
function CompareAssessments({ patientId, onClose }: { patientId: string; onClose: () => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [a, setA] = useState(''); const [b, setB] = useState('');
  useEffect(() => { api('/assessments', { query: { patientId } }).then((r) => { setRows(r.data); if (r.data.length > 1) { setA(r.data[r.data.length - 1].id); setB(r.data[0].id); } }); }, [patientId]);
  const A = rows.find((x) => x.id === a), B = rows.find((x) => x.id === b);
  const sel = (v: string, set: (s: string) => void) => <select className="input" value={v} onChange={(e) => set(e.target.value)}><option value="">— elegir —</option>{rows.map((r) => <option key={r.id} value={r.id}>{fmtDate(r.assessedOn)} · {L.assessment[r.type]}</option>)}</select>;
  const show = (r: any, k: string) => (k === 'type' ? L.assessment[r?.[k]] : k.endsWith('On') || k.endsWith('Date') ? fmtDate(r?.[k]) : r?.[k]) || '—';
  return (
    <Modal title="Comparar valoraciones" onClose={onClose} wide>
      {rows.length < 2 ? <Empty>Se necesitan al menos 2 valoraciones</Empty> : (
        <table className="t"><thead><tr><th style={{ width: 170 }} /><th>{sel(a, setA)}</th><th>{sel(b, setB)}</th></tr></thead>
          <tbody>{AFIELDS.map(([k, l]) => <tr key={k}><td><b>{l}</b></td><td>{A ? show(A, k) : ''}</td><td>{B ? show(B, k) : ''}</td></tr>)}</tbody></table>
      )}
    </Modal>
  );
}
export function AssessmentsTab({ patientId, reload }: TabProps) {
  const [cmp, setCmp] = useState(false);
  return (
    <>
      <CrudTable endpoint="assessments" module="assessments" noun="valoración" addLabel="Nueva valoración" query={{ patientId }} fixed={{ patientId }} onChange={reload} wide
        extraHeader={<button className="btn" onClick={() => setCmp(true)}>Comparar valoraciones</button>}
        fields={[
          { name: 'type', label: 'Tipo', type: 'select', options: opts('assessment'), help: 'Vacío = inicial si es la primera' },
          { name: 'assessedOn', label: 'Fecha', type: 'date', default: todayStr(), required: true },
          PHYSIO_FIELD,
          { name: 'nextReviewDate', label: 'Próxima revisión', type: 'date' },
          { name: 'diagnosis', label: 'Diagnóstico estético', type: 'textarea' }, { name: 'goals', label: 'Objetivos del paciente', type: 'textarea' },
          { name: 'results', label: 'Seguimiento de resultados', type: 'textarea' }, { name: 'recommendations', label: 'Recomendaciones', type: 'textarea' },
        ]}
        columns={[
          { key: 'assessedOn', label: 'Fecha', render: (r) => fmtDate(r.assessedOn) },
          { key: 'type', label: 'Tipo', render: (r) => <Pill value={r.type === 'initial' ? 'info' : 'mute'} label={L.assessment[r.type]} /> },
          { key: 'diagnosis', label: 'Diagnóstico' }, { key: 'goals', label: 'Objetivos' }, { key: 'results', label: 'Resultados' },
          { key: 'physio', label: 'Fisioterapeuta', render: (r) => r.physiotherapist?.fullName ?? '—' },
          { key: 'next', label: 'Próx. revisión', render: (r) => fmtDate(r.nextReviewDate) },
        ]} />
      {cmp && <CompareAssessments patientId={patientId} onClose={() => setCmp(false)} />}
    </>
  );
}

/* ───── Medidas y evolución ───── */
const MET: [string, string, string, string][] = [['weight', 'Peso (kg)', 'kg', '#2c7a73'], ['bmi', 'IMC', '', '#9a6a12'], ['waist', 'Cintura (cm)', 'cm', '#2b6491'], ['abdomen', 'Abdomen (cm)', 'cm', '#a83a3a'], ['hip', 'Cadera (cm)', 'cm', '#6b4f9a'], ['arms', 'Brazos (cm)', 'cm', '#4f8a3a'], ['legs', 'Piernas (cm)', 'cm', '#c06a2b']];
export function MeasurementsTab({ patientId, reload }: TabProps) {
  const [rows, setRows] = useState<any[]>([]);
  const [rk, setRk] = useState(0);
  const [sel, setSel] = useState(['weight']);
  useEffect(() => { api('/measurements', { query: { patientId, limit: 500 } }).then((r) => setRows([...r.data].reverse())); }, [patientId, rk]);
  const labels = rows.map((r) => fmtDate(r.measuredOn).slice(0, 5));
  const num = (k: string) => rows.map((r) => (r[k] == null ? null : Number(r[k])));
  const first = rows[0], last = rows[rows.length - 1];
  return (
    <div className="stack">
      <div className="card">
        <div className="row between wrap"><h3>Gráfico de evolución</h3>
          <div className="row wrap">{MET.map(([k, l, , c]) => (
            <label key={k} className="row small"><input type="checkbox" checked={sel.includes(k)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, k] : s.filter((x) => x !== k)))} /><i style={{ width: 9, height: 9, background: c, borderRadius: 2 }} />{l.split(' (')[0]}</label>
          ))}</div></div>
        <LineChart labels={labels} series={MET.filter(([k]) => sel.includes(k)).map(([k, l, , c]) => ({ name: l, color: c, values: num(k) }))} />
        {rows.length > 1 && (
          <div className="table-wrap" style={{ marginTop: 12 }}><table className="t"><thead><tr><th>Medida</th><th>Inicial ({fmtDate(first.measuredOn)})</th><th>Actual ({fmtDate(last.measuredOn)})</th><th>Cambio</th></tr></thead>
            <tbody>{MET.filter(([k]) => first[k] != null && last[k] != null).map(([k, l]) => { const d = Math.round((last[k] - first[k]) * 100) / 100; return <tr key={k}><td>{l}</td><td>{first[k]}</td><td>{last[k]}</td><td style={{ color: d <= 0 ? 'var(--ok)' : 'var(--bad)', fontWeight: 600 }}>{d > 0 ? '+' : ''}{d}</td></tr>; })}</tbody></table></div>
        )}
      </div>
      <CrudTable endpoint="measurements" module="measurements" noun="medición" addLabel="Registrar medidas" allowDelete query={{ patientId }} fixed={{ patientId }} refreshKey={rk}
        onChange={() => { setRk((x) => x + 1); reload(); }}
        beforeSubmit={(d) => {
          const { extraText, ...rest } = d;
          if (extraText) { const extra: Record<string, number> = {}; String(extraText).split(',').forEach((p) => { const [k, v] = p.split(':'); if (k && v && !isNaN(Number(v))) extra[k.trim()] = Number(v); }); rest.extra = extra; }
          return rest;
        }}
        fields={[
          { name: 'measuredOn', label: 'Fecha', type: 'date', default: todayStr(), required: true },
          { name: 'weight', label: 'Peso (kg)', type: 'number', step: '0.01' }, { name: 'height', label: 'Talla (cm)', type: 'number', step: '0.1', help: 'El IMC se calcula automáticamente' },
          { name: 'waist', label: 'Cintura (cm)', type: 'number', step: '0.1' }, { name: 'abdomen', label: 'Abdomen (cm)', type: 'number', step: '0.1' },
          { name: 'hip', label: 'Cadera (cm)', type: 'number', step: '0.1' }, { name: 'arms', label: 'Brazos (cm)', type: 'number', step: '0.1' }, { name: 'legs', label: 'Piernas (cm)', type: 'number', step: '0.1' },
          { name: 'extraText', label: 'Otras medidas', full: true, placeholder: 'Muslo: 55, Pantorrilla: 36', help: 'Formato nombre: valor, separadas por coma' },
          { name: 'notes', label: 'Notas', type: 'textarea' },
        ]}
        columns={[
          { key: 'measuredOn', label: 'Fecha', render: (r) => fmtDate(r.measuredOn) }, { key: 'weight', label: 'Peso' }, { key: 'bmi', label: 'IMC' },
          { key: 'waist', label: 'Cintura' }, { key: 'abdomen', label: 'Abdomen' }, { key: 'hip', label: 'Cadera' }, { key: 'arms', label: 'Brazos' }, { key: 'legs', label: 'Piernas' },
          { key: 'extra', label: 'Otras', render: (r) => Object.entries(r.extra || {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || '—' },
        ]} />
    </div>
  );
}
