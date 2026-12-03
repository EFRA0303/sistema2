'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { Empty, Err, Modal } from '@/components/ui';
import { Select } from '@/components/Select';
import { Icon } from '@/components/Icon';

type Ans = 'yes' | 'no' | 'unk' | null;
type Sec = { ans: Ans; items: any[]; text: string; note: string };
type Kind = 'chips' | 'rows' | 'text';
type Def = { key: string; label: string; ic: string; kind: Kind; ph: string; addLabel?: string; aPh?: string; bPh?: string; bHint?: string; noteLabel?: string; notePh?: string; noteHint?: string; bPill?: boolean };

/* Íconos propios (trazo) para esta pantalla */
const IC: Record<string, string[]> = {
  heart: ['M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z', 'M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27'],
  alert: ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3', 'M12 9v4', 'M12 17h.01'],
  pill: ['m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z', 'm8.5 8.5 7 7'],
  cal: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z'],
  layers: ['m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z', 'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65', 'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65'],
  shield: ['M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z', 'm9 12 2 2 4-4'],
  file: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M10 9H8', 'M16 13H8', 'M16 17H8'],
  run: ['M22 12h-4l-3 9L9 3l-3 9H2'],
  ban: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z', 'm4.9 4.9 14.2 14.2'],
  glass: ['M8 22h8', 'M12 11v11', 'm19 3-7 8-7-8Z'],
  leaf: ['M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z', 'M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12'],
  moon: ['M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'],
  venus: ['M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z', 'M12 15v7', 'M9 19h6'],
  clock: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z', 'M12 6v6l4 2'],
  drop: ['M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z'],
  cig: ['M18 12H2v4h16', 'M22 12v4', 'M7 12v4', 'M18 8c0-2.5-2-2.5-2-5', 'M22 8c0-2.5-2-2.5-2-5'],
  plus: ['M5 12h14', 'M12 5v14'],
  x: ['M18 6 6 18', 'm6 6 12 12'],
  pen: ['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z'],
  info: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z', 'M12 16v-4', 'M12 8h.01'],
  check: ['M20 6 9 17l-5-5'],
  down: ['m6 9 6 6 6-6'],
  trash: ['M3 6h18', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6', 'M10 11v6', 'M14 11v6', 'M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2'],
};
const I = ({ n, s = 20 }: { n: string; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{(IC[n] ?? []).map((d, k) => <path key={k} d={d} />)}</svg>
);

const SECS: Record<string, Def> = {
  chronic: { key: 'chronic', label: 'Enfermedades crónicas', ic: 'heart', kind: 'chips', ph: 'Ej. Hipertensión arterial' },
  allergies: { key: 'allergies', label: 'Alergias', ic: 'alert', kind: 'chips', ph: 'Ej. Penicilina', noteLabel: 'Reacción', notePh: 'Reacción (opcional)', noteHint: 'Reacción: no registrada' },
  medications: { key: 'medications', label: 'Medicamentos actuales', ic: 'pill', kind: 'rows', ph: '', addLabel: 'Agregar medicamento', aPh: 'Ej. Losartán 50 mg', bPh: 'Dosis y frecuencia (opcional)', bHint: 'Dosis y frecuencia adicionales: no registradas' },
  surgeries: { key: 'surgeries', label: 'Cirugías previas', ic: 'cal', kind: 'rows', ph: '', addLabel: 'Agregar cirugía', aPh: 'Ej. Cesárea', bPh: 'Año', bPill: true },
  implants: { key: 'implants', label: 'Implantes o dispositivos', ic: 'layers', kind: 'rows', ph: '', addLabel: 'Agregar implante', aPh: 'Ej. Prótesis de cadera', bPh: 'Ubicación y fecha (opcional)', bHint: 'Ubicación y fecha: no registradas' },
  restrictions: { key: 'restrictions', label: 'Restricciones registradas', ic: 'shield', kind: 'text', ph: 'Ej. Cuidado en zona de cicatriz de cesárea', noteLabel: 'Precisión', notePh: 'Precisión (opcional)', noteHint: 'Información declarada; pendiente de precisar' },
};
const TABS: { id: string; label: string; ic: string; keys: string[] }[] = [
  { id: 'p', label: 'Patológicos y personales', ic: 'heart', keys: ['chronic', 'allergies', 'medications', 'surgeries', 'implants', 'restrictions'] },
  { id: 'l', label: 'Estilo de vida', ic: 'run', keys: [] },
  { id: 'g', label: 'Ginecológicos', ic: 'venus', keys: [] },
];
const LIFE_LBL: Record<string, string> = { act: 'Actividad habitual', days: 'Ejercicio (días/semana)', sleepH: 'Horas de sueño', rest: 'Descanso percibido', tob: 'Tabaco', tobQty: 'Cigarrillos por día', tobFreq: 'Frecuencia de tabaco', alc: 'Alcohol', alcFreq: 'Frecuencia de alcohol', meals: 'Comidas al día', diet: 'Alimentación percibida', dinner: 'Cena habitual', fast: 'Comida rápida', water: 'Agua al día (L)', evac: 'Evacuaciones', evacUnit: 'Evacuaciones (unidad)', notes: 'Observaciones (estilo de vida)', gMode: 'Registro ginecológico', gPreg: 'Embarazos', gNat: 'Partos naturales', gCes: 'Cesáreas', gPregNow: 'Embarazo actual', gWeeks: 'Semanas de gestación', gLact: 'Lactancia actual', gLactM: 'Meses de lactancia', gLmp: 'Última menstruación', gLmpNo: 'No recuerda última menstruación', gCycle: 'Ciclo menstrual', gPms: 'Retención premenstrual', gContra: 'Usa método anticonceptivo', gMethod: 'Método anticonceptivo', gContraNote: 'Detalle anticoncepción', gMeno: 'Menopausia', gNotes: 'Observaciones (ginecológicos)' };
const HLBL: Record<string, string> = { ...Object.fromEntries(Object.values(SECS).map((d) => [d.key, d.label])), observations: 'Observaciones adicionales', chronicConditions: 'Enfermedades crónicas', surgeries: 'Cirugías previas', medications: 'Medicamentos actuales', allergies: 'Alergias', contraindications: 'Contraindicaciones', history: 'Antecedentes médicos', bloodType: 'Grupo sanguíneo' };
const blank = (): Sec => ({ ans: null, items: [], text: '', note: '' });
const split = (t: string) => t.split(/[\n;,]+/).map((x) => x.replace(/^\s*[-•]\s*/, '').trim()).filter(Boolean);

/** Si el paciente aún no tiene antecedentes estructurados, se arman desde los textos que ya tenía */
function fromLegacy(rec: any) {
  const S: Record<string, Sec> = {};
  const t = (n: string) => String(rec?.[n] ?? '').trim();
  const NO = /^(ninguna?|ningun[ao]s?)( conocid[ao]s?)?\.?$|^(no|no tiene|sin alergias?( conocidas?)?|no toma medicamentos|n\/?a)\.?$/i;
  const conv = (key: string, name: string, rows = false) => {
    const x = t(name); const s = blank();
    if (x) { if (NO.test(x)) s.ans = 'no'; else { s.ans = 'yes'; s.items = split(x).map((a) => (rows ? { a, b: '' } : a)); } }
    S[key] = s;
  };
  conv('chronic', 'chronicConditions'); conv('allergies', 'allergies'); conv('medications', 'medications', true); conv('surgeries', 'surgeries', true);
  const c = t('contraindications'); const r = blank(); if (c) { if (NO.test(c)) r.ans = 'no'; else { r.ans = 'yes'; r.text = c; } } S.restrictions = r;
  const h = t('history'); const obs = [h, t('observations')].filter(Boolean).join('\n');
  return { sections: S, observations: obs };
}
const initial = (rec: any) => {
  const d = rec?.details?.sections ? rec.details : fromLegacy(rec);
  const sections: Record<string, Sec> = {};
  Object.keys(SECS).forEach((k) => { const x = { ...blank(), ...(d.sections?.[k] ?? {}) }; if (x.ans === 'unk') x.ans = null; sections[k] = x; });
  return { sections, observations: String(d.observations ?? ''), life: { ...(d.life ?? {}) } as Record<string, string> };
};

function Seg({ v, on }: { v: Ans; on: (a: Ans) => void }) {
  return (
    <div className="ans-seg" role="group">
      {([['yes', 'Sí'], ['no', 'No']] as [Ans, string][]).map(([k, l]) => (
        <button key={k} type="button" className={v === k ? 'on' : ''} aria-pressed={v === k} onClick={() => on(v === k ? null : k)}>{l}</button>))}
    </div>
  );
}


/* ───── Estilo de vida: opciones rápidas y cantidades ───── */
type Life = Record<string, string>;
const FREQ = ['1 vez al mes', '2–3 veces al mes', '1 vez por semana', '2–3 veces por semana', 'Casi a diario'];
const Choice = ({ label, opts, v, on }: { label: string; opts: string[]; v?: string; on: (x: string) => void }) => (
  <div className="l-f"><label>{label}</label>
    <div className="ans-seg">{opts.map((o) => <button key={o} type="button" className={v === o ? 'on' : ''} aria-pressed={v === o} onClick={() => on(v === o ? '' : o)}>{o}</button>)}</div></div>
);
const Num = ({ label, v, on, unit, min = 0, max, step = 1 }: { label: string; v?: string; on: (x: string) => void; unit?: string; min?: number; max?: number; step?: number }) => (
  <div className="l-f"><label>{label}</label>
    <div className="row" style={{ gap: 8 }}><input className="input l-num" type="number" min={min} max={max} step={step} value={v ?? ''} onChange={(e) => on(e.target.value)} />{unit && <span className="l-unit">{unit}</span>}</div></div>
);
const Pick = ({ label, opts, v, on, ph = 'Seleccionar…' }: { label: string; opts: string[]; v?: string; on: (x: string) => void; ph?: string }) => (
  <div className="l-f"><label>{label}</label>
    <Select className="input" value={v ?? ''} onChange={(e) => on(e.target.value)}><option value="">{ph}</option>{opts.map((o) => <option key={o} value={o}>{o}</option>)}</Select></div>
);
function LifeEdit({ l, set }: { l: Life; set: (k: string, v: string) => void }) {
  const smokes = l.tob === 'Actualmente'; const drinks = l.alc === 'Ocasional' || l.alc === 'Frecuente';
  return (
    <div className="a-grid">
      <div className="a-card"><div className="a-h"><b><I n="run" s={22} /> Actividad física</b></div>
        <div className="l-row"><Choice label="Actividad habitual" opts={['Sedentaria', 'Intermedia', 'Activa']} v={l.act} on={(x) => set('act', x)} /><Num label="Ejercicio" v={l.days} max={7} on={(x) => set('days', x)} unit="días/semana" /></div></div>
      <div className="a-card"><div className="a-h"><b><I n="moon" s={22} /> Sueño</b></div>
        <div className="l-row"><Num label="Horas por noche" v={l.sleepH} max={24} step={0.5} on={(x) => set('sleepH', x)} unit="h" /><Choice label="Descanso percibido" opts={['Bueno', 'Regular', 'Malo']} v={l.rest} on={(x) => set('rest', x)} /></div></div>
      <div className="a-card"><div className="a-h"><b><I n="cig" s={22} /> Tabaco</b></div>
        <Choice label="Consumo" opts={['Nunca', 'Exfumador/a', 'Actualmente']} v={l.tob} on={(x) => set('tob', x)} />
        {smokes ? <div className="l-row"><Num label="Cigarrillos" v={l.tobQty} on={(x) => set('tobQty', x)} unit="por día" /><Pick label="Frecuencia" opts={['Diario', 'Fines de semana', 'Ocasional']} v={l.tobFreq} on={(x) => set('tobFreq', x)} /></div> : <div className="small muted">Si fuma, se solicita cantidad y frecuencia.</div>}</div>
      <div className="a-card"><div className="a-h"><b><I n="glass" s={22} /> Alcohol</b></div>
        <div className="l-row"><Choice label="Consumo" opts={['No consume', 'Ocasional', 'Frecuente']} v={l.alc} on={(x) => set('alc', x)} />
          {drinks && <div className="l-f"><label>Frecuencia</label><div className="row" style={{ gap: 8 }}><Select className="input" value={l.alcFreq ?? ''} onChange={(e) => set('alcFreq', e.target.value)}><option value="">Seleccionar…</option>{FREQ.map((o) => <option key={o} value={o}>{o}</option>)}</Select>{!l.alcFreq && <span className="l-pend">Pendiente</span>}</div></div>}</div></div>
      <div className="a-card"><div className="a-h"><b><I n="leaf" s={22} /> Alimentación</b></div>
        <div className="l-row"><Num label="Comidas al día" v={l.meals} max={10} on={(x) => set('meals', x)} /><Num label="Alimentación percibida" v={l.diet} max={10} on={(x) => set('diet', x)} unit="/ 10" /></div>
        <div className="small muted" style={{ marginTop: -6 }}>Valoración del paciente</div>
        <div className="l-row"><Pick label="Cena habitual" opts={['No cena', 'Ligera', 'Moderada', 'Abundante']} v={l.dinner} on={(x) => set('dinner', x)} /><Pick label="Comida rápida" opts={['Nunca', ...FREQ]} v={l.fast} on={(x) => set('fast', x)} /></div></div>
      <div className="a-card"><div className="a-h"><b><I n="drop" s={22} /> Hidratación y evacuación</b></div>
        <div className="l-row"><Num label="Agua al día" v={l.water} step={0.25} on={(x) => set('water', x)} unit="L/día" /><div className="l-f"><label>Evacuaciones</label><div className="row" style={{ gap: 8 }}><input className="input l-num" type="number" min={0} value={l.evac ?? ''} onChange={(e) => set('evac', e.target.value)} /><Select className="input" value={l.evacUnit ?? ''} onChange={(e) => set('evacUnit', e.target.value)}><option value="">Seleccionar…</option><option value="por día">Por día</option><option value="por semana">Por semana</option></Select></div></div></div>
        <div className="small muted">Indica la cantidad y su unidad.</div></div>
    </div>
  );
}
function LifeView({ l }: { l: Life }) {
  const P = <span className="v-pend">Pendiente</span>;
  const line = (parts: (string | false | undefined)[]) => { const x = parts.filter(Boolean) as string[]; return x.length ? x.join(' · ') : null; };
  const cards: [string, string, React.ReactNode][] = [
    ['Actividad física', 'run', line([l.act, l.days && `${l.days} días/semana`])],
    ['Sueño', 'moon', line([l.sleepH && `${l.sleepH} h por noche`, l.rest && `Descanso ${l.rest.toLowerCase()}`])],
    ['Tabaco', 'cig', line([l.tob, l.tob === 'Actualmente' && (l.tobQty ? `${l.tobQty} por día` : 'cantidad pendiente'), l.tobFreq])],
    ['Alcohol', 'glass', line([l.alc, (l.alc === 'Ocasional' || l.alc === 'Frecuente') && (l.alcFreq || 'frecuencia pendiente')])],
    ['Alimentación', 'leaf', line([l.meals && `${l.meals} comidas al día`, l.diet && `Alimentación ${l.diet}/10`, l.dinner && (l.dinner === 'No cena' ? l.dinner : `Cena ${l.dinner.toLowerCase()}`), l.fast && `Comida rápida: ${l.fast.toLowerCase()}`])],
    ['Hidratación y evacuación', 'drop', line([l.water && `${l.water} L de agua al día`, l.evac && `${l.evac} evacuación${l.evac === '1' ? '' : 'es'} ${l.evacUnit || ''}`.trim()])],
  ];
  return (
    <>
      <div className="a-grid">{cards.map(([t, ic, v]) => <div key={t} className="v-card"><div className="v-h"><I n={ic} s={22} /><b>{t}</b></div>{v ? <div className="v-text">{v}</div> : P}</div>)}</div>
      <div className="v-obs"><span className="v-h"><I n="file" s={22} /><b>Observaciones adicionales</b></span><span className="v-obs-t">{l.notes || <span className="v-pend">Sin información registrada</span>}</span></div>
    </>
  );
}


/* ───── Ginecológicos ───── */
const YNU = ['Sí', 'No', 'No sabe'];
const Step = ({ label, v, on }: { label: string; v?: string; on: (x: string) => void }) => {
  const n = Number(v) || 0;
  return (<div className="l-f"><label>{label}</label><div className="g-step"><button type="button" aria-label="Menos" onClick={() => on(String(Math.max(0, n - 1)))}>−</button><b>{v === undefined || v === '' ? '—' : n}</b><button type="button" aria-label="Más" onClick={() => on(String(n + 1))}>+</button></div></div>);
};
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="g-rw"><span>{label}</span><div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{children}</div></div>;
const PendTag = () => <span className="l-pend">ⓘ Pendiente</span>;
const METHODS = ['Anticonceptivo oral', 'DIU', 'Implante', 'Inyectable', 'Preservativo', 'Parche', 'Ligadura de trompas', 'Método natural', 'Otro'];
const MENO = ['No refiere', 'Perimenopausia', 'Menopausia', 'No sabe'];
function GynEdit({ l, set, surg, goP }: { l: Life; set: (k: string, v: string) => void; surg: any[]; goP: () => void }) {
  const mode = l.gMode || 'reg';
  const ces = surg.find((x) => /ces[aá]rea/i.test(x.a));
  return (
    <>
      <div className="g-mode"><span><I n="info" s={18} /> Registro de esta sección</span>
        {([['reg', 'Registrar información'], ['na', 'No aplica'], ['pnr', 'Prefiere no responder']] as [string, string][]).map(([k, t]) => (
          <label key={k} className={mode === k ? 'on' : ''}><input type="radio" name="gmode" checked={mode === k} onChange={() => set('gMode', k)} /> {t}</label>))}</div>
      {mode !== 'reg' ? <div className="v-pend" style={{ padding: 12 }}>{mode === 'na' ? 'Esta sección no aplica a este paciente.' : 'El paciente prefiere no responder esta sección.'}</div> : (
        <div className="a-grid">
          <div className="a-card"><div className="a-h"><b><I n="heart" s={22} /> Embarazos y partos</b></div>
            <div className="l-row"><Step label="Embarazos" v={l.gPreg} on={(x) => set('gPreg', x)} /><Step label="Partos naturales" v={l.gNat} on={(x) => set('gNat', x)} /><Step label="Cesáreas" v={l.gCes} on={(x) => set('gCes', x)} /></div>
            {ces && <div className="g-link"><I n="pill" s={20} /><div className="grow"><b>{ces.a}{ces.b ? ` · ${ces.b}` : ''}</b><div className="small muted">Vinculada a Cirugías previas</div></div><button type="button" className="btn sm" onClick={goP}>Ver registro</button></div>}</div>
          <div className="a-card"><div className="a-h"><b><I n="venus" s={22} /> Embarazo y lactancia</b></div>
            <Row label="Embarazo actual"><div className="ans-seg">{YNU.map((o) => <button key={o} type="button" className={l.gPregNow === o ? 'on' : ''} onClick={() => set('gPregNow', l.gPregNow === o ? '' : o)}>{o}</button>)}</div></Row>
            {l.gPregNow === 'Sí' && <Row label="Semanas de gestación"><input className="input l-num" type="number" min={1} max={42} value={l.gWeeks ?? ''} onChange={(e) => set('gWeeks', e.target.value)} /></Row>}
            <Row label="Lactancia actual"><div className="ans-seg">{YNU.map((o) => <button key={o} type="button" className={l.gLact === o ? 'on' : ''} onClick={() => set('gLact', l.gLact === o ? '' : o)}>{o}</button>)}</div></Row>
            {l.gLact === 'Sí' && <Row label="Meses de lactancia"><input className="input l-num" type="number" min={0} max={48} value={l.gLactM ?? ''} onChange={(e) => set('gLactM', e.target.value)} /></Row>}
            <div className="small muted"><i>Si corresponde, se abren los detalles.</i></div></div>
          <div className="a-card"><div className="a-h"><b><I n="cal" s={22} /> Ciclo menstrual</b></div>
            <Row label="Última menstruación"><input className="input" type="date" disabled={l.gLmpNo === '1'} value={l.gLmp ?? ''} onChange={(e) => set('gLmp', e.target.value)} /><label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={l.gLmpNo === '1'} onChange={(e) => { set('gLmpNo', e.target.checked ? '1' : ''); if (e.target.checked) set('gLmp', ''); }} /> No recuerda</label></Row>
            <Row label="Ciclo"><div className="ans-seg">{['Regular', 'Irregular', 'No sabe', 'No aplica'].map((o) => <button key={o} type="button" className={l.gCycle === o ? 'on' : ''} onClick={() => set('gCycle', l.gCycle === o ? '' : o)}>{o}</button>)}</div></Row>
            <Row label="Retención premenstrual"><div className="ans-seg">{YNU.map((o) => <button key={o} type="button" className={l.gPms === o ? 'on' : ''} onClick={() => set('gPms', l.gPms === o ? '' : o)}>{o}</button>)}</div>{!l.gPms && <PendTag />}</Row></div>
          <div className="a-card"><div className="a-h"><b><I n="pill" s={22} /> Anticoncepción</b></div>
            <Row label="¿Usa algún método?"><div className="ans-seg">{YNU.map((o) => <button key={o} type="button" className={l.gContra === o ? 'on' : ''} onClick={() => set('gContra', l.gContra === o ? '' : o)}>{o}</button>)}</div></Row>
            {l.gContra === 'Sí' && <>
              <Row label="Método anticonceptivo"><Select className="input" value={l.gMethod ?? ''} onChange={(e) => set('gMethod', e.target.value)}><option value="">Seleccionar método…</option>{METHODS.map((o) => <option key={o} value={o}>{o}</option>)}</Select>{!l.gMethod && <PendTag />}</Row>
              <input className="input" placeholder="+ Agregar detalle (opcional)" maxLength={300} value={l.gContraNote ?? ''} onChange={(e) => set('gContraNote', e.target.value)} /></>}</div>
          <div className="a-card" style={{ gridColumn: '1 / -1' }}><div className="a-h"><b><I n="clock" s={22} /> Menopausia</b></div>
            <Row label="Situación referida"><Select className="input" value={l.gMeno ?? ''} onChange={(e) => set('gMeno', e.target.value)}><option value="">Seleccionar…</option>{MENO.map((o) => <option key={o} value={o}>{o}</option>)}</Select><span className="small muted">No refiere, perimenopausia, menopausia o no sabe</span></Row></div>
        </div>)}
    </>
  );
}
function GynView({ l, surg }: { l: Life; surg: any[] }) {
  if (l.gMode === 'na') return <div className="v-card"><div className="v-h"><I n="venus" s={22} /><b>Ginecológicos</b></div><div className="v-none">No aplica</div></div>;
  if (l.gMode === 'pnr') return <div className="v-card"><div className="v-h"><I n="venus" s={22} /><b>Ginecológicos</b></div><div className="v-none">Prefiere no responder</div></div>;
  const line = (parts: (string | false | undefined)[]) => { const x = parts.filter(Boolean) as string[]; return x.length ? x.join(' · ') : null; };
  const n = (v?: string, one = '', many = '') => (v === undefined || v === '' ? undefined : `${v} ${v === '1' ? one : many}`);
  const lmp = l.gLmpNo === '1' ? 'Última menstruación: no recuerda' : l.gLmp ? `Última menstruación: ${l.gLmp.split('-').reverse().join('/')}` : undefined;
  const ces = surg.find((x) => /ces[aá]rea/i.test(x.a));
  const cards: [string, string, string | null][] = [
    ['Embarazos y partos', 'heart', line([n(l.gPreg, 'embarazo', 'embarazos'), n(l.gNat, 'parto natural', 'partos naturales'), n(l.gCes, 'cesárea', 'cesáreas'), ces && `Cesárea${ces.b ? ' ' + ces.b : ''} (en Cirugías previas)`])],
    ['Embarazo y lactancia', 'venus', line([l.gPregNow && `Embarazo actual: ${l.gPregNow}${l.gPregNow === 'Sí' && l.gWeeks ? ` (${l.gWeeks} semanas)` : ''}`, l.gLact && `Lactancia: ${l.gLact}${l.gLact === 'Sí' && l.gLactM ? ` (${l.gLactM} meses)` : ''}`])],
    ['Ciclo menstrual', 'cal', line([lmp, l.gCycle && `Ciclo ${l.gCycle.toLowerCase()}`, l.gPms && `Retención premenstrual: ${l.gPms}`])],
    ['Anticoncepción', 'pill', line([l.gContra && `Usa método: ${l.gContra}`, l.gContra === 'Sí' && (l.gMethod || 'método pendiente'), l.gContraNote])],
    ['Menopausia', 'clock', l.gMeno ?? null],
  ];
  return (
    <>
      <div className="a-grid">{cards.map(([t, ic, v]) => <div key={t} className="v-card"><div className="v-h"><I n={ic} s={22} /><b>{t}</b></div>{v ? <div className="v-text">{v}</div> : <span className="v-pend">Pendiente</span>}</div>)}</div>
      <div className="v-obs"><span className="v-h"><I n="file" s={22} /><b>Observaciones adicionales</b></span><span className="v-obs-t">{l.gNotes || <span className="v-pend">Sin información registrada</span>}</span></div>
    </>
  );
}

/* ───── Edición ───── */
function EditSec({ d, s, set }: { d: Def; s: Sec; set: (s: Sec) => void }) {
  const [add, setAdd] = useState('');
  const upd = (p: Partial<Sec>) => set({ ...s, ...p });
  const commit = () => { const x = add.trim(); if (x) { upd({ items: [...s.items, x] }); setAdd(''); } };
  return (
    <div className="a-card">
      <div className="a-h"><b><I n={d.ic} s={22} /> {d.label}</b><Seg v={s.ans} on={(a) => upd({ ans: a })} /></div>
      {s.ans === 'yes' && (
        <div className="a-body">
          {d.kind === 'chips' && (
            <>
              <div className="a-chips">
                {s.items.map((x, k) => <span key={k} className={'a-chip' + (d.key === 'allergies' ? ' bad' : '')}>{x}<button type="button" aria-label={`Quitar ${x}`} onClick={() => upd({ items: s.items.filter((_, i) => i !== k) })}><I n="x" s={14} /></button></span>)}
                <input className="a-add" placeholder={d.ph} value={add} maxLength={80} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }} onBlur={commit} />
                <button type="button" className="a-plus" onClick={commit}><I n="plus" s={15} /> Agregar</button>
              </div>
              {d.noteLabel && <input className="input" aria-label={d.noteLabel} placeholder={d.notePh} maxLength={200} value={s.note} onChange={(e) => upd({ note: e.target.value })} />}
            </>)}
          {d.kind === 'rows' && (
            <>
              {s.items.map((x, k) => (
                <div key={k} className="a-row">
                  <input className="input" aria-label={d.label} placeholder={d.aPh} maxLength={120} value={x.a} onChange={(e) => upd({ items: s.items.map((y, i) => (i === k ? { ...y, a: e.target.value } : y)) })} />
                  <input className={'input' + (d.bPill ? ' narrow' : '')} aria-label="Detalle" placeholder={d.bPh} maxLength={120} value={x.b} onChange={(e) => upd({ items: s.items.map((y, i) => (i === k ? { ...y, b: e.target.value } : y)) })} />
                  <button type="button" className="a-del" aria-label="Quitar" onClick={() => upd({ items: s.items.filter((_, i) => i !== k) })}><I n="trash" s={16} /></button>
                </div>))}
              <button type="button" className="a-plus" onClick={() => upd({ items: [...s.items, { a: '', b: '' }] })}><I n="plus" s={15} /> {d.addLabel}</button>
            </>)}
          {d.kind === 'text' && (
            <>
              <textarea className="input" aria-label={d.label} placeholder={d.ph} maxLength={1000} value={s.text} onChange={(e) => upd({ text: e.target.value })} />
              {d.noteLabel && <input className="input" aria-label={d.noteLabel} placeholder={d.notePh} maxLength={200} value={s.note} onChange={(e) => upd({ note: e.target.value })} />}
            </>)}
        </div>)}
    </div>
  );
}

/* ───── Vista ───── */
function ViewSec({ d, s, tone }: { d: Def; s: Sec; tone?: 'bad' | 'warn' }) {
  const hasItems = s.items.length > 0 || !!s.text;
  const title = tone && s.ans === 'yes' && hasItems ? (d.key === 'allergies' ? 'Alergias registradas' : d.label) : d.label;
  return (
    <div className={'v-card' + (tone && s.ans === 'yes' && hasItems ? ' ' + tone : '')}>
      <div className="v-h"><I n={d.ic} s={22} /><b>{title}</b></div>
      {s.ans === null && <div className="v-pend">Pendiente</div>}
      {s.ans === 'no' && <div className="v-none">No</div>}
      {s.ans === 'yes' && !hasItems && <div className="v-pend">Pendiente de detallar</div>}
      {s.ans === 'yes' && hasItems && (
        <>
          {d.kind === 'chips' && (d.key === 'allergies'
            ? <div className="a-chips">{s.items.map((x, k) => <span key={k} className="a-chip bad">{x}</span>)}</div>
            : <div className="v-lines">{s.items.map((x, k) => <div key={k}>{x}</div>)}</div>)}
          {d.kind === 'rows' && <div className="v-lines">{s.items.map((x, k) => (
            <div key={k} className="v-rowi"><div><b>{x.a}</b>{!d.bPill && !x.b && d.bHint && <i>{d.bHint}</i>}{!d.bPill && x.b && <i className="det">{x.b}</i>}</div>{d.bPill && x.b && <span className="v-year">{x.b}</span>}</div>))}</div>}
          {d.kind === 'text' && <div className="v-text">{s.text}</div>}
          {d.noteLabel && <i className="v-note">{d.key === 'allergies' ? `Reacción: ${s.note || 'no registrada'}` : s.note || d.noteHint}</i>}
        </>)}
    </div>
  );
}

export function AntecedentesTab({ patientId, reload }: { patientId: string; reload?: () => void }) {
  const { can } = useAuth();
  const [rec, setRec] = useState<any>();
  const [tab, setTab] = useState('p');
  const [draft, setDraft] = useState<ReturnType<typeof initial> | null>(null);
  const [obsOpen, setObsOpen] = useState(false);
  const [hist, setHist] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { api(`/patients/${patientId}/medical-record`).then(setRec); }, [patientId]);
  if (!rec) return <Empty>Cargando…</Empty>;
  const editable = can('patients', 'edit');
  const data = initial(rec);
  const cur = TABS.find((t) => t.id === tab)!;

  async function save() {
    if (!draft) return; setBusy(true); setErr(''); setMsg('');
    try {
      const r = await api(`/patients/${patientId}/medical-record`, { method: 'PUT', body: { details: draft } });
      setRec(r); setDraft(null); setMsg('Cambios guardados'); reload?.();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  const upd = (k: string, s: Sec) => setDraft((d) => (d ? { ...d, sections: { ...d.sections, [k]: s } } : d));
  const upAt = rec.updatedAt ? new Date(rec.updatedAt) : null;

  return (
    <div className="card ant3">
      <div className="a-top">
        <span className="a-ic"><Icon name="list" size={26} /></span>
        <div className="grow"><h3 style={{ margin: 0 }}>Antecedentes</h3>
          <div className="small muted">{draft ? (tab === 'l' ? 'Registra los hábitos con opciones rápidas y cantidades.' : tab === 'g' ? 'Completa la información con opciones rápidas y cantidades.' : 'Registra solo lo necesario y amplía los detalles cuando corresponda.') : upAt ? `Última actualización: ${upAt.toLocaleDateString('es-BO', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '')} · ${upAt.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })}` : 'Aún sin registrar'}</div></div>
        {editable && !draft && <button className="btn primary" onClick={() => { setDraft(JSON.parse(JSON.stringify(data))); setMsg(''); setErr(''); }}><I n="pen" s={17} /> Editar antecedentes</button>}
      </div>
      {msg && !draft && <div className="a-saved"><span><I n="check" s={15} /></span> {msg}</div>}
      <div className="a-tabs" role="tablist">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}><I n={t.ic} s={20} /> {t.label}</button>)}
      </div>

      {draft ? (
        <>
          {tab === 'l' ? <LifeEdit l={draft.life} set={(k, v) => setDraft({ ...draft, life: { ...draft.life, [k]: v } })} />
            : tab === 'g' ? <GynEdit l={draft.life} set={(k, v) => setDraft((d) => (d ? { ...d, life: { ...d.life, [k]: v } } : d))} surg={draft.sections.surgeries.ans === 'yes' ? draft.sections.surgeries.items : []} goP={() => setTab('p')} />
            : <div className="a-grid">{cur.keys.map((k) => <EditSec key={k} d={SECS[k]} s={draft.sections[k]} set={(s) => upd(k, s)} />)}</div>}
          <div className="a-obs">
            <button type="button" className="a-obs-h" onClick={() => setObsOpen((x) => !x)} aria-expanded={obsOpen}><span><I n="plus" s={18} /> <b>Observaciones adicionales</b> <span className="muted">(opcional)</span></span><I n="down" s={18} /></button>
            {tab === 'l'
              ? (obsOpen || draft.life.notes) && <textarea className="input" aria-label="Observaciones adicionales" placeholder="Hábitos que el equipo deba tener presentes" maxLength={2000} value={draft.life.notes ?? ''} onChange={(e) => setDraft({ ...draft, life: { ...draft.life, notes: e.target.value } })} />
              : tab === 'g'
              ? (obsOpen || draft.life.gNotes) && <textarea className="input" aria-label="Observaciones adicionales" placeholder="Cualquier dato ginecológico importante" maxLength={2000} value={draft.life.gNotes ?? ''} onChange={(e) => setDraft({ ...draft, life: { ...draft.life, gNotes: e.target.value } })} />
              : (obsOpen || draft.observations) && <textarea className="input" aria-label="Observaciones adicionales" placeholder="Cualquier dato importante que el equipo deba tener presente" maxLength={2000} value={draft.observations} onChange={(e) => setDraft({ ...draft, observations: e.target.value })} />}
          </div>
          <Err msg={err} />
          <div className="a-foot"><span className="small muted"><I n="info" s={16} /> {tab === 'l' ? 'Sin responder = pendiente. No se completan respuestas automáticamente.' : tab === 'g' ? 'Los campos sin responder quedan pendientes.' : 'Las respuestas sin completar quedan pendientes.'}</span>
            <span className="row" style={{ gap: 8 }}><button className="btn" onClick={() => setDraft(null)} disabled={busy}>Cancelar</button><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar antecedentes'}</button></span></div>
        </>
      ) : (
        <>
          {tab === 'p' ? (
            <div className="a-grid">
              <ViewSec d={SECS.allergies} s={data.sections.allergies} tone="bad" />
              <ViewSec d={SECS.restrictions} s={data.sections.restrictions} tone="warn" />
              <ViewSec d={SECS.chronic} s={data.sections.chronic} />
              <ViewSec d={SECS.medications} s={data.sections.medications} />
              <ViewSec d={SECS.surgeries} s={data.sections.surgeries} />
              <ViewSec d={SECS.implants} s={data.sections.implants} />
            </div>
          ) : tab === 'l' ? <LifeView l={data.life} /> : tab === 'g' ? <GynView l={data.life} surg={data.sections.surgeries.ans === 'yes' ? data.sections.surgeries.items : []} /> : <div className="a-grid">{cur.keys.map((k) => <ViewSec key={k} d={SECS[k]} s={data.sections[k]} />)}</div>}
          {tab === 'p' && (
            <div className="v-obs"><span className="v-h"><I n="file" s={22} /><b>Observaciones adicionales</b></span><span className="v-obs-t">{data.observations || <span className="v-pend">Sin información registrada</span>}</span></div>)}
          <div className="a-foot"><span className="small muted"><I n="info" s={16} /> La información no registrada se muestra como pendiente.</span>
            <button className="btn" onClick={() => api(`/patients/${patientId}/medical-record/history`).then(setHist).catch((e) => setErr(e.message))}><I n="clock" s={17} /> Ver historial de cambios</button></div>
          <Err msg={err} />
        </>
      )}

      {hist && (
        <Modal title="Historial de cambios" onClose={() => setHist(null)} wide>
          {hist.length === 0 ? <Empty>Aún no hay cambios registrados.</Empty> : hist.map((h) => (
            <div key={h.id} className="ant-hist">
              <div className="small muted">{fmtDateTime(h.at)} · {h.by}</div>
              {Object.entries(h.changes).map(([k, c]: any) => <div key={k}><b>{HLBL[k] ?? (k.startsWith('life_') ? LIFE_LBL[k.slice(5)] : null) ?? k}:</b> <span className="muted">{c.from || 'Sin registrar'}</span> → {c.to || 'Sin registrar'}</div>)}
            </div>))}
        </Modal>)}
    </div>
  );
}
