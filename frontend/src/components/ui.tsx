'use client';
import { useEffect, useState } from 'react';
import { fileUrl } from '@/lib/api';
import { TONE } from '@/lib/format';

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')}>
        <div className="modal-head"><h2>{title}</h2><button className="btn sm" onClick={onClose}>✕</button></div>
        {children}
      </div>
    </div>
  );
}

export function Pill({ value, label }: { value: string; label?: string }) {
  const tone = ['ok', 'warn', 'bad', 'info', 'mute'].includes(value) ? value : TONE[value] || 'mute';
  return <span className={'pill ' + tone}>{label ?? value}</span>;
}

export function Tabs({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) {
  return <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={k === value ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}</div>;
}

export function Progress({ value, max }: { value: number; max: number }) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return <div className="progress" title={`${value}/${max}`}><i style={{ width: pct + '%' }} /></div>;
}

export const Empty = ({ children }: { children: React.ReactNode }) => <div className="empty">{children}</div>;
export const Err = ({ msg }: { msg?: string }) => (msg ? <div className="err">{msg}</div> : null);

/** Imagen con descarga autenticada (las fotos clínicas no son públicas) */
export function AuthImage({ id, alt, style }: { id: string; alt?: string; style?: React.CSSProperties }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let url: string | undefined; let off = false;
    fileUrl(id).then((u) => { url = u; if (!off) setSrc(u); }).catch(() => {});
    return () => { off = true; if (url) URL.revokeObjectURL(url); };
  }, [id]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={alt || ''} style={style} /> : <div style={{ ...style, background: 'var(--surface-muted)', minHeight: 60 }} />;
}

export async function openFile(id: string) {
  const u = await fileUrl(id); window.open(u, '_blank');
}

/* ───── Gráficos SVG simples ───── */
export function LineChart({ labels, series, height = 220 }: { labels: string[]; series: { name: string; color: string; values: (number | null)[] }[]; height?: number }) {
  const W = 640, H = height, pad = { l: 44, r: 30, t: 14, b: 30 };
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  if (!all.length || labels.length < 1) return <Empty>Sin datos suficientes para graficar</Empty>;
  let min = Math.min(...all), max = Math.max(...all);
  if (min === max) { min -= 1; max += 1; }
  const span = max - min; min -= span * 0.1; max += span * 0.1;
  const x = (i: number) => pad.l + (labels.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (labels.length - 1));
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  const ticks = [0, 1, 2, 3, 4].map((i) => min + ((max - min) * i) / 4);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Gráfico de evolución">
        {ticks.map((t, i) => (<g key={i}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--line)' }} /><text x={pad.l - 6} y={y(t) + 4} fontSize="11" textAnchor="end" style={{ fill: 'var(--muted)' }}>{t.toFixed(1)}</text></g>))}
        {labels.map((l, i) => (labels.length <= 8 || i % Math.ceil(labels.length / 8) === 0) && <text key={i} x={x(i)} y={H - 8} fontSize="11" textAnchor="middle" style={{ fill: 'var(--muted)' }}>{l}</text>)}
        {series.map((s) => {
          const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)] as const));
          const d = pts.filter(Boolean).map((p, i) => `${i ? 'L' : 'M'}${p![0]},${p![1]}`).join(' ');
          return (<g key={s.name}><path d={d} fill="none" stroke={s.color} strokeWidth="2.5" />{pts.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r="4" style={{ fill: 'var(--surface)' }} stroke={s.color} strokeWidth="2"><title>{`${s.name}: ${s.values[i]} (${labels[i]})`}</title></circle>)}</g>);
        })}
      </svg>
      {series.length > 1 && <div className="row wrap small">{series.map((s) => <span key={s.name} className="row"><i style={{ width: 10, height: 10, background: s.color, borderRadius: 2, display: 'inline-block' }} />{s.name}</span>)}</div>}
    </div>
  );
}

export function BarChart({ data, color = 'var(--brand)', fmt = (n: number) => String(n) }: { data: { label: string; value: number }[]; color?: string; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <Empty>Sin datos</Empty>;
  return (
    <div className="stack" style={{ gap: 7 }}>
      {data.map((d) => (
        <div key={d.label} className="row" style={{ gap: 8 }}>
          <div className="small" style={{ width: 130, flex: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.label}>{d.label}</div>
          <div className="grow" style={{ background: 'var(--surface-muted)', borderRadius: 6, height: 18 }}>
            <div style={{ width: `${(d.value / max) * 100}%`, background: color, height: '100%', borderRadius: 6, minWidth: d.value ? 3 : 0 }} />
          </div>
          <div className="small" style={{ width: 70, textAlign: 'right' }}>{fmt(d.value)}</div>
        </div>
      ))}
    </div>
  );
}
