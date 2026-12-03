import { L, fmtDate, fmtTime, money } from '@/lib/format';

/** Comprobante de compra (paquete o tratamiento adquirido) dibujado en un lienzo: lo que se ve es lo que se exporta (PNG/PDF) o se imprime. */
const W = 560, PAD = 30, SCALE = 2;
const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, Arial, sans-serif';
const INK = '#000000', MUT = '#222222', LINE = '#cfdcd9';

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = []; let line = '';
  for (const w of String(text ?? '').split(/\s+/).filter(Boolean)) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width <= max || !line) line = t; else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  return out.length ? out : ['—'];
}
const dmy = (d: any) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/\./g, '') : '—');
export const purchaseStatus = (d: any): { label: string; fg: string; bg: string } =>
  Number(d.balance) <= 0.004 && Number(d.total) > 0 ? { label: 'Pagado', fg: '#14532d', bg: '#bbf7d0' } : Number(d.paid) > 0.004 ? { label: 'Pago parcial', fg: '#7a4a00', bg: '#fde8b0' } : { label: 'Pendiente', fg: '#8a1c1c', bg: '#fcd5d5' };
export const methodsText = (d: any) => { const m = [...new Set((d.payments ?? []).map((p: any) => L.method[p.method] ?? p.method))]; return m.length ? m.join(' + ') : 'Sin pago registrado'; };

export function drawPurchaseReceipt(d: any, logo: ImageBitmap | null, brand = '#0f8f83'): HTMLCanvasElement {
  const H = 2400; const tall = document.createElement('canvas'); tall.width = W * SCALE; tall.height = H * SCALE;
  const c = tall.getContext('2d')!; c.scale(SCALE, SCALE); c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
  let y = 28;
  const font = (px: number, weight: number | string = 400, italic = false) => { c.font = `${italic ? 'italic ' : ''}${weight} ${px}px ${FONT}`; };
  const center = (t: string, px: number, weight: number | string = 400, color = INK, gap = 6) => { font(px, weight); c.fillStyle = color; c.textAlign = 'center'; for (const l of wrap(c, t, W - PAD * 2)) { y += px; c.fillText(l, W / 2, y); y += 3; } y += gap; };
  const rule = (gap = 10) => { y += gap; c.strokeStyle = LINE; c.lineWidth = 1; c.beginPath(); c.moveTo(PAD, y); c.lineTo(W - PAD, y); c.stroke(); y += gap; };
  const pair = (l: string, r: string, o: { bold?: boolean; size?: number; color?: string } = {}) => {
    const px = o.size ?? 15; font(px, o.bold ? 800 : 500); c.fillStyle = o.color ?? INK; c.textAlign = 'left'; c.fillText(l, PAD + 2, y + px); c.textAlign = 'right'; font(px, o.bold ? 800 : 600); c.fillText(r, W - PAD - 2, y + px); y += px + 9;
  };
  const co = d.company ?? {};

  // Encabezado: logo + nombre del spa
  if (logo) { const h = 78, w = Math.min(W - PAD * 2, (logo.width / logo.height) * h); c.drawImage(logo, (W - w) / 2, y, w, h); y += h + 6; }
  center(String(co.name || 'SPA').toUpperCase(), 25, 800, INK, 2);
  if (co.subtitle) center(String(co.subtitle).toUpperCase(), 13, 600, INK, 4);
  const phones = [co.phone1, co.phone2].filter(Boolean).join(' · ') || co.whatsapp;
  if (co.address) center(co.address, 12, 500, MUT, 0);
  if (phones) center(`Cel: ${phones}`, 12, 500, MUT, 0);
  y += 6; rule(4);

  center('COMPROBANTE DE COMPRA', 24, 800, INK, 4);
  center(`N.º ${String(d.number ?? '').replace(/^\D+/, '').padStart(6, '0') || d.number}  ·  Adquisición ID: ${String(d.adquisicion ?? 1).padStart(3, '0')}`, 13.5, 500, INK, 2);
  center(`${dmy(d.createdAt)}  ·  ${fmtTime(d.createdAt)}`, 13.5, 500, INK, 4);

  rule(8);
  font(14, 500); c.fillStyle = INK; c.textAlign = 'left'; c.fillText('Paciente:', PAD + 2, y + 15); const pw = c.measureText('Paciente: ').width;
  if (d.patient?.code) { font(14, 800); c.fillText(d.patient.code, PAD + 2 + pw, y + 15); }
  font(16, 800); c.fillStyle = INK; c.textAlign = 'right'; c.fillText(d.patient?.name ?? '—', W - PAD - 2, y + 15); y += 24;
  rule(2);
  font(17, 800); c.fillStyle = INK; c.textAlign = 'left'; c.fillText('Detalle de la compra', PAD + 2, y + 18); y += 30;
  rule(0);

  // Ítem principal
  const title = d.package?.name || d.treatments?.[0]?.name || d.concept || 'Compra';
  font(17, 800); c.fillStyle = INK; c.textAlign = 'left';
  const tl = wrap(c, title, W - PAD * 2 - 130); tl.forEach((l, i) => c.fillText(l, PAD + 2, y + 18 + i * 21));
  font(16, 800); c.textAlign = 'right'; c.fillText(money(d.subtotal || d.total), W - PAD - 2, y + 18); y += tl.length * 21 + 4;
  const code = d.package?.code || (d.package ? '' : d.treatments?.[0]?.code);
  if (code) { font(12.5, 500); c.fillStyle = MUT; c.textAlign = 'left'; c.fillText(code, PAD + 2, y + 12); y += 20; }
  const ts: any[] = d.treatments ?? [];
  if (ts.length) {
    font(14.5, 500); c.fillStyle = INK; c.textAlign = 'left'; c.fillText('Incluye:', PAD + 2, y + 14); y += 24;
    for (const t of ts) {
      c.fillStyle = INK; c.beginPath(); c.arc(PAD + 12, y + 8, 3, 0, Math.PI * 2); c.fill();
      font(14, 500); c.fillStyle = INK; c.textAlign = 'left';
      const ls = wrap(c, `${t.total} ${Number(t.total) === 1 ? 'sesión' : 'sesiones'} de ${t.name}`, W - PAD * 2 - 30); ls.forEach((l, i) => c.fillText(l, PAD + 26, y + 13 + i * 18)); y += ls.length * 18 + 4;
    }
    const start = ts.map((t) => t.startDate).filter(Boolean).sort()[0]; const exp = ts.map((t) => t.expiresAt).filter(Boolean).sort()[0];
    y += 4; font(14, 800); c.fillStyle = INK; c.textAlign = 'left'; c.fillText('Inicio:', PAD + 2, y + 14); const iw = c.measureText('Inicio: ').width;
    font(14, 500); c.fillStyle = INK; c.fillText(dmy(start), PAD + 2 + iw, y + 14); y += 22;
    if (exp) { font(13, 500); c.fillStyle = MUT; c.fillText(`Válido hasta el ${dmy(exp)}`, PAD + 2, y + 12); y += 20; }
  }
  rule(6);

  // Totales
  if (Number(d.discount) > 0.004) pair('Descuento', `− ${money(d.discount)}`, { color: '#15803d' });
  pair('Total de la compra', money(d.total));
  const paidUp = Number(d.balance) <= 0.004 && Number(d.total) > 0;
  if (paidUp) pair('Monto pagado', money(d.paid), { bold: true });
  else {
    pair('Anticipo recibido', money(d.paid));
    y += 2; c.fillStyle = '#cdeee8'; c.beginPath(); (c as any).roundRect(PAD - 4, y, W - PAD * 2 + 8, 40, 8); c.fill();
    font(19, 800); c.fillStyle = INK; c.textAlign = 'left'; c.fillText('Saldo pendiente', PAD + 6, y + 27); c.textAlign = 'right'; c.fillText(money(d.balance), W - PAD - 6, y + 27); y += 52;
  }

  rule(2);
  font(14.5, 500); c.fillStyle = INK; c.textAlign = 'left'; c.fillText(`Método de pago: ${methodsText(d)}`, PAD + 2, y + 20);
  const st = purchaseStatus(d); font(13.5, 600); const tw = c.measureText(st.label).width + 28;
  c.fillStyle = st.bg; c.beginPath(); (c as any).roundRect(W - PAD - tw, y + 3, tw, 26, 7); c.fill(); c.fillStyle = st.fg; c.textAlign = 'center'; c.fillText(st.label, W - PAD - tw / 2, y + 21); y += 42;
  rule(2);
  font(15, 500, true); c.fillStyle = INK; c.textAlign = 'center'; c.fillText(`Gracias por confiar en ${co.name || 'nosotros'}.`, W / 2, y + 22); y += 44;

  const out = document.createElement('canvas'); out.width = W * SCALE; out.height = Math.ceil(y) * SCALE;
  const o = out.getContext('2d')!; o.drawImage(tall, 0, 0);
  return out;
}

/** Mensaje de WhatsApp con el resumen de la compra (la imagen del comprobante se adjunta aparte). */
export function purchaseMessage(d: any): string {
  const co = d.company?.name ?? 'nuestro spa'; const first = String(d.patient?.name ?? '').split(' ')[0];
  const ts: any[] = d.treatments ?? []; const st = purchaseStatus(d);
  return [
    `Hola ${first}, gracias por confiar en *${co}*. 🌿`,
    `Le compartimos el comprobante de su compra *N.º ${String(d.number ?? '').replace(/^\D+/, '') || d.number}*:`,
    `• ${d.package?.name || ts[0]?.name || d.concept}`,
    ...ts.map((t) => `   – ${t.total} ${Number(t.total) === 1 ? 'sesión' : 'sesiones'} de ${t.name}`),
    `• Total: ${money(d.total)}`, `• Pagado: ${money(d.paid)}`,
    Number(d.balance) > 0.004 ? `• Saldo pendiente: ${money(d.balance)}` : `• Estado: ${st.label}`,
  ].join('\n');
}
export { fmtDate };
