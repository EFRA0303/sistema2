import { L, fmtDate, fmtTime, money } from '@/lib/format';

/** Recibo de pago dibujado en un lienzo: lo que se ve es exactamente lo que se exporta (PNG o PDF). */
const W = 620, PAD = 34, SCALE = 2;
const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, Arial, sans-serif';

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = []; let line = '';
  for (const w of String(text ?? '').split(/\s+/).filter(Boolean)) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width <= max || !line) line = t; else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  return out.length ? out : ['—'];
}

export async function loadLogo(url: string | null): Promise<ImageBitmap | null> {
  if (!url) return null;
  try { const r = await fetch(url); if (!r.ok) return null; return await createImageBitmap(await r.blob()); } catch { return null; }
}

export function drawReceipt(r: any, logo: ImageBitmap | null, brand = '#0f8f83'): HTMLCanvasElement {
  const tall = document.createElement('canvas'); tall.width = W * SCALE; tall.height = 2600 * SCALE;
  const c = tall.getContext('2d')!; c.scale(SCALE, SCALE);
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, 2600);
  const INK = '#16211f', MUT = '#5d6b68', LINE = '#d9e2e0';
  let y = 30;
  const font = (px: number, weight: number | string = 400, italic = false) => { c.font = `${italic ? 'italic ' : ''}${weight} ${px}px ${FONT}`; };
  const center = (t: string, px: number, weight: number | string = 400, color = INK, gap = 6) => { font(px, weight); c.fillStyle = color; c.textAlign = 'center'; for (const l of wrap(c, t, W - PAD * 2)) { y += px; c.fillText(l, W / 2, y); y += gap; } };
  const dashed = () => { y += 8; c.save(); c.setLineDash([5, 4]); c.strokeStyle = '#8a9794'; c.lineWidth = 1; c.beginPath(); c.moveTo(PAD, y); c.lineTo(W - PAD, y); c.stroke(); c.restore(); y += 10; };
  const band = (t: string) => { y += 6; c.fillStyle = brand; c.globalAlpha = 0.2; c.fillRect(PAD, y, W - PAD * 2, 28); c.globalAlpha = 1; c.strokeStyle = brand; c.lineWidth = 1; c.strokeRect(PAD + 0.5, y + 0.5, W - PAD * 2 - 1, 27); font(13, 800); c.fillStyle = INK; c.textAlign = 'center'; c.fillText(t.toUpperCase(), W / 2, y + 19); y += 36; };
  const LBL = PAD + 178;                        // las etiquetas terminan aquí (alineadas a la derecha)
  const row = (label: string, value: string, o: { bold?: boolean; color?: string; right?: boolean; tag?: string; tagColor?: string } = {}) => {
    font(12.5, 700); c.fillStyle = MUT; c.textAlign = 'right'; c.fillText(`${label.toUpperCase()} :`, LBL, y + 14);
    font(14, o.bold ? 800 : 500); c.fillStyle = o.color ?? INK;
    const x0 = LBL + 12, maxW = W - PAD - x0 - (o.tag ? 150 : 0);
    const lines = wrap(c, value, o.right ? 130 : maxW);
    lines.forEach((l, i) => { if (o.right) { c.textAlign = 'right'; c.fillText(l, x0 + 130, y + 14 + i * 18); } else { c.textAlign = 'left'; c.fillText(l, x0, y + 14 + i * 18); } });
    if (o.tag) { font(12.5, 800); c.fillStyle = o.tagColor ?? INK; c.textAlign = 'left'; c.fillText(o.tag, x0 + 146, y + 14); }
    const h = Math.max(1, lines.length) * 18 + 4;
    c.strokeStyle = LINE; c.lineWidth = 1; c.beginPath(); c.moveTo(x0 - 4, y + h); c.lineTo(W - PAD, y + h); c.stroke();
    y += h + 5;
  };

  // ── Encabezado: logo y datos del spa ──
  const co = r.company ?? {};
  if (logo) { const h = 96, w = Math.min(W - PAD * 2, (logo.width / logo.height) * h); c.drawImage(logo, (W - w) / 2, y, w, h); y += h + 8; }
  center(co.name || 'SPA', 22, 800, INK, 4);
  if (co.subtitle) center(String(co.subtitle).toUpperCase(), 11, 700, MUT, 4);
  y += 4;
  if (co.address) center(co.address, 13.5, 700, INK, 4);
  const phones = [co.phone1, co.phone2].filter(Boolean).join(' · ') || co.whatsapp;
  if (phones) center(`Cel: ${phones}`, 13, 700, INK, 2);
  if (co.taxId) center(`NIT: ${co.taxId}`, 12, 500, MUT, 2);
  dashed();

  band('Recibo de pago');
  row('N° de recibo', String(r.receiptNumber ?? '—').padStart(5, '0'), { bold: true });
  row('Fecha', fmtDate(r.paidAt));
  row('Hora', fmtTime(r.paidAt));
  row('N° de operación', r.operation ?? '—');
  dashed();

  band('Datos del paciente');
  row('Paciente', `${r.patient ?? '—'}${r.patientCode ? ` (${r.patientCode})` : ''}`, { bold: true });
  row('Servicio', r.concept ?? '—');
  row('Profesional', r.professional || 'Por asignar');
  dashed();

  // Detalle de la compra: cada línea de la nota (la sesión y los productos que se llevó)
  const items: any[] = Array.isArray(r.items) ? r.items : [];
  if (items.length > 1 || items.some((i) => i.productId)) {
    band('Detalle de la compra');
    for (const i of items) {
      const q = Number(i.quantity) || 1; const label = `${i.description}${q !== 1 ? ` × ${q}` : ''}`;
      font(13.5, 500); c.fillStyle = INK; c.textAlign = 'left';
      const lines = wrap(c, label, W - PAD * 2 - 130);
      lines.forEach((l, k) => c.fillText(l, PAD + 8, y + 14 + k * 17));
      font(13.5, 700); c.textAlign = 'right'; c.fillText(money(q * Number(i.unitPrice)), W - PAD - 8, y + 14);
      const h = lines.length * 17 + 5; c.strokeStyle = LINE; c.lineWidth = 1; c.beginPath(); c.moveTo(PAD, y + h); c.lineTo(W - PAD, y + h); c.stroke(); y += h + 4;
    }
    if (Number(r.discount) > 0) { font(13.5, 500); c.fillStyle = '#15803d'; c.textAlign = 'left'; c.fillText('Descuento', PAD + 8, y + 14); c.textAlign = 'right'; c.fillText(`− ${money(r.discount)}`, W - PAD - 8, y + 14); y += 24; }
    dashed();
  }

  band('Resumen del pago');
  const paidUp = Number(r.pending) <= 0.004;
  row('Precio total', money(r.total), { bold: true, right: true });
  row('Monto pagado hoy', money(r.amount), { right: true });
  row('Total pagado', money(r.paidAccum), { right: true });
  row('Método de pago', L.method[r.method] ?? r.method ?? '—', { right: true });
  row('Saldo pendiente', money(Math.max(0, r.pending)), { bold: true, right: true, color: paidUp ? '#15803d' : '#b42318', tag: paidUp ? 'PAGADO' : 'PAGO PENDIENTE', tagColor: paidUp ? '#15803d' : '#b42318' });

  if (r.treatments?.length) {
    dashed(); band('Seguimiento de sesiones');
    for (const t of r.treatments) {
      const left = Math.max(0, Number(t.total) - Number(t.used));
      row(t.name, `${t.used} de ${t.total} realizadas · ${left === 0 ? 'completado' : `${left} pendiente${left === 1 ? '' : 's'}`}`);
    }
    const exp = r.treatments.map((t: any) => t.expiresAt).filter(Boolean).sort()[0];
    if (exp) { font(11.5, 500, true); c.fillStyle = MUT; c.textAlign = 'center'; y += 12; c.fillText(`Sesiones válidas hasta el ${fmtDate(exp)}`, W / 2, y); y += 6; }
  }
  if (r.history?.length > 1) {
    dashed(); band('Historial de pagos');
    for (const h of r.history) row(`Recibo ${String(h.receiptNumber ?? '').padStart(5, '0')}`, `${fmtDate(h.paidAt)} · ${money(h.amount)} · ${L.method[h.method] ?? h.method}`, { bold: h.receiptNumber === r.receiptNumber });
  }
  dashed();
  y += 6; font(17, 600, true); c.fillStyle = INK; c.textAlign = 'center'; y += 17; c.fillText(`Gracias por confiar en ${co.name || 'nosotros'}`, W / 2, y); y += 28;

  const out = document.createElement('canvas'); out.width = W * SCALE; out.height = Math.ceil(y) * SCALE;
  const o = out.getContext('2d')!; o.drawImage(tall, 0, 0);
  o.strokeStyle = '#c5d0cd'; o.lineWidth = 2; o.strokeRect(1, 1, out.width - 2, out.height - 2);
  return out;
}

const toBlob = (cv: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('No se pudo generar la imagen'))), type, q));
export const receiptPng = (cv: HTMLCanvasElement) => toBlob(cv, 'image/png');

/** PDF de una página con el recibo (la imagen JPEG incrustada). No necesita librerías. */
export async function receiptPdf(cv: HTMLCanvasElement): Promise<Blob> {
  const jpg = new Uint8Array(await (await toBlob(cv, 'image/jpeg', 0.94)).arrayBuffer());
  const wPt = 420, hPt = Math.round((cv.height / cv.width) * wPt);            // ancho fijo; alto proporcional
  const enc = new TextEncoder(); const parts: Uint8Array[] = []; const offs: number[] = []; let len = 0;
  const push = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n: number, body: string | (() => void)) => { offs[n] = len; push(`${n} 0 obj\n`); if (typeof body === 'string') push(body); else body(); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, () => { push(`<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); push(jpg); push('\nendstream'); });
  const content = `q ${wPt} 0 0 ${hPt} 0 0 cm /Im0 Do Q`;
  obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  const xref = len;
  push(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => `${String(offs[n]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

export function saveBlob(b: Blob, name: string) {
  const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}
/** Exporta una tabla a CSV (se abre en Excel). */
export function saveCsv(name: string, head: string[], rows: (string | number | null | undefined)[][]) {
  const cell = (v: any) => { const s = v == null ? '' : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const txt = '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
  saveBlob(new Blob([txt], { type: 'text/csv;charset=utf-8' }), name);
}
