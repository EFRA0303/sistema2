'use client';
import { Icon } from './Icon';
import { Select } from './Select';
import { money } from '@/lib/format';

export type PkgItem = { treatmentId: string; sessions: number };
const priceOf = (trs: any[], id: string) => Number(trs.find((t) => t.id === id)?.price) || 0;

/** Totales de un paquete: sesiones, suma a precio suelto, ahorro y precio por sesión. */
export function pkgTotals(items: PkgItem[], trs: any[], price?: number | string | null) {
  const list = items.filter((i) => i.treatmentId);
  const sessions = list.reduce((a, i) => a + (Number(i.sessions) || 0), 0);
  const sum = list.reduce((a, i) => a + priceOf(trs, i.treatmentId) * (Number(i.sessions) || 0), 0);
  const p = price === '' || price == null ? sum : Number(price) || 0;
  const saving = sum - p;
  return { sessions, sum, price: p, saving, off: sum > 0 ? Math.round((saving / sum) * 100) : 0, perSession: sessions ? p / sessions : 0 };
}

/** Editor de «qué incluye» un paquete: tratamiento, N.º de sesiones (modificable), precio unitario y subtotal. */
export function PackageItems({ items, setItems, treatments }: { items: PkgItem[]; setItems: (fn: (x: PkgItem[]) => PkgItem[]) => void; treatments: any[] }) {
  const used = (k: number) => new Set(items.filter((_, i) => i !== k).map((i) => i.treatmentId));
  return (
    <div className="pki">
      <div className="pki-h"><span>Tratamiento</span><span>Sesiones</span><span>Precio unit.</span><span>Subtotal</span><span /></div>
      {items.map((it, k) => {
        const u = priceOf(treatments, it.treatmentId);
        return (
          <div key={k} className="pki-r">
            <Select className="input" value={it.treatmentId} onChange={(e) => setItems((x) => x.map((y, i) => (i === k ? { ...y, treatmentId: e.target.value } : y)))}>
              <option value="">— Tratamiento —</option>
              {treatments.filter((t) => (t.active || t.id === it.treatmentId) && !used(k).has(t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
            <div className="pki-n">
              <button type="button" className="btn sm" aria-label="Quitar una sesión" onClick={() => setItems((x) => x.map((y, i) => (i === k ? { ...y, sessions: Math.max(1, (Number(y.sessions) || 1) - 1) } : y)))}>−</button>
              <input className="input" type="number" min="1" aria-label="Número de sesiones" value={it.sessions} onChange={(e) => setItems((x) => x.map((y, i) => (i === k ? { ...y, sessions: Math.max(1, Math.floor(Number(e.target.value)) || 1) } : y)))} />
              <button type="button" className="btn sm" aria-label="Agregar una sesión" onClick={() => setItems((x) => x.map((y, i) => (i === k ? { ...y, sessions: (Number(y.sessions) || 0) + 1 } : y)))}>+</button>
            </div>
            <span className="pki-u" data-l="Precio unit.">{it.treatmentId ? money(u) : '—'}</span>
            <b className="pki-s" data-l="Subtotal">{it.treatmentId ? money(u * (Number(it.sessions) || 0)) : '—'}</b>
            <button type="button" className="btn link icon-del" title="Quitar" aria-label="Quitar tratamiento" onClick={() => setItems((x) => x.filter((_, i) => i !== k))}><Icon name="trash" size={16} /></button>
          </div>
        );
      })}
      <button type="button" className="btn sm" onClick={() => setItems((x) => [...x, { treatmentId: '', sessions: 1 }])}>+ Agregar tratamiento</button>
    </div>
  );
}

/** Resumen de precio del paquete completo. */
export function PackageTotals({ items, treatments, price }: { items: PkgItem[]; treatments: any[]; price?: number | string | null }) {
  const t = pkgTotals(items, treatments, price);
  return (
    <div className="pkt">
      <div><span>Sesiones en total</span><b>{t.sessions}</b></div>
      <div><span>Suma a precio suelto</span><b>{money(t.sum)}</b></div>
      {t.saving > 0.004 && <div className="ok"><span>Ahorro del paquete ({t.off} %)</span><b>− {money(t.saving)}</b></div>}
      {t.saving < -0.004 && <div className="bad"><span>El paquete cuesta más que las sesiones sueltas</span><b>+ {money(-t.saving)}</b></div>}
      <div className="tot"><span>Precio del paquete</span><b>{money(t.price)}</b></div>
      <div className="mut"><span>Precio por sesión</span><b>{t.sessions ? money(t.perSession) : '—'}</b></div>
    </div>
  );
}
