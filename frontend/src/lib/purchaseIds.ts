/** Misma numeración de «ID 001» que Tratamientos, Sesiones y Citas: por fecha de inicio, incluye las compras anuladas. */
export type PurchaseInfo = { id: string; name: string; n: number; cancelled: boolean; saleNoteId: string | null; ptIds: string[] };

export function purchaseIds(pts: any[]): { byNote: Map<string, PurchaseInfo>; list: PurchaseInfo[] } {
  const m = new Map<string, any[]>();
  for (const r of pts) { const k = r.saleNoteId ?? `pt:${r.id}`; m.set(k, [...(m.get(k) ?? []), r]); }
  const raw = [...m.entries()].map(([key, rows]) => {
    rows.sort((a, b) => String(a.treatment?.name).localeCompare(String(b.treatment?.name), 'es'));
    const f = rows[0]; const pk = f.package;
    return { key, rows, name: pk ? (pk.custom ? String(pk.name).split(' · ')[0] : pk.name) : f.treatment?.name ?? 'Tratamiento', start: rows.map((r) => r.startDate).sort()[0] as string };
  }).sort((a, b) => a.start.localeCompare(b.start) || a.key.localeCompare(b.key));
  const list: PurchaseInfo[] = raw.map((g, i) => ({ id: String(i + 1).padStart(3, '0'), name: g.name, n: i + 1, cancelled: g.rows.every((r: any) => r.status === 'cancelled'), saleNoteId: g.rows[0].saleNoteId ?? null, ptIds: g.rows.map((r: any) => r.id) }));
  const byNote = new Map<string, PurchaseInfo>();
  for (const p of list) if (p.saleNoteId) byNote.set(p.saleNoteId, p);
  return { byNote, list };
}
