import { L, fmtTime, money } from '@/lib/format';

/** Comprobante de recibo de pago (mismo diseño del comprobante de compra) con los pagos anteriores, productos, saldo o «Pagado». */
const W = 560, PAD = 30, SCALE = 2;
const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, Arial, sans-serif';
const INK = '#000000', MUT = '#222222', LINE = '#cfdcd9';
const dmy = (d: any) => (d ? new Date(d).toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/La_Paz' }).replace(/\./g, '') : '—');
const dmyD = (d: any) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/\./g, '') : '—');

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = []; let line = '';
  for (const w of String(text ?? '').split(/\s+/).filter(Boolean)) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width <= max || !line) line = t; else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  return out.length ? out : ['—'];
}

export function paymentStatus(r: any) {
  const pk: any[] = r.packages ?? [];
  const due = pk.some((p) => Number(p.balanceAtDate) > 0.004);
  return due ? { label: 'Pago parcial', fg: '#7a4a00', bg: '#fde8b0' } : { label: 'Pagado', fg: '#14532d', bg: '#bbf7d0' };
}

export function drawPaymentReceipt(r: any, o: { logo: ImageBitmap | null; brand?: string; ids?: Map<string, string>; pts?: any[] }): HTMLCanvasElement {
  const { logo, ids, pts = [] } = o;
  const H = 4200; const tall = document.createElement('canvas'); tall.width = W * SCALE; tall.height = H * SCALE;
  const c = tall.getContext('2d')!; c.scale(SCALE, SCALE); c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
  let y = 28;
  const font = (px: number, weight: number | string = 400, italic = false) => { c.font = `${italic ? 'italic ' : ''}${weight} ${px}px ${FONT}`; };
  const center = (t: string, px: number, weight: number | string = 400, color = INK, gap = 6) => { font(px, weight); c.fillStyle = color; c.textAlign = 'center'; for (const l of wrap(c, t, W - PAD * 2)) { y += px; c.fillText(l, W / 2, y); y += 4; } y += gap; };
  const rule = (gap = 10) => { y += gap; c.strokeStyle = LINE; c.lineWidth = 1; c.beginPath(); c.moveTo(PAD, y); c.lineTo(W - PAD, y); c.stroke(); y += gap; };
  const pair = (l: string, rr: string, op: { bold?: boolean; size?: number; color?: string; muted?: boolean } = {}) => {
    const px = op.size ?? 15; font(px, op.bold ? 800 : 500); c.fillStyle = op.color ?? (op.muted ? MUT : INK); c.textAlign = 'left';
    const ls = wrap(c, l, W - PAD * 2 - 120); ls.forEach((t, i) => c.fillText(t, PAD + 2, y + px + i * (px + 4)));
    c.textAlign = 'right'; font(px, op.bold ? 800 : 600); c.fillText(rr, W - PAD - 2, y + px); y += ls.length * (px + 4) + 4;
  };
  const head = (t: string) => { font(17, 800); c.fillStyle = INK; c.textAlign = 'left'; c.fillText(t, PAD + 2, y + 18); y += 30; };
  const co = r.company ?? {};

  if (logo) { const h = 78, w = Math.min(W - PAD * 2, (logo.width / logo.height) * h); c.drawImage(logo, (W - w) / 2, y, w, h); y += h + 6; }
  center(String(co.name || 'SPA').toUpperCase(), 25, 800, INK, 2);
  if (co.subtitle) center(String(co.subtitle).toUpperCase(), 13, 600, INK, 4);
  const phones = [co.phone1, co.phone2].filter(Boolean).join(' · ') || co.whatsapp;
  if (co.address) center(co.address, 12, 500, MUT, 0);
  if (phones) center(`Cel: ${phones}`, 12, 500, MUT, 0);
  y += 6; rule(4);

  center('RECIBO DE PAGO', 24, 800, INK, 4);
  center(`N.º ${String(r.number ?? '').replace(/^\D+/, '').padStart(6, '0') || r.number}`, 13.5, 500, INK, 2);
  center(`${dmy(r.paidAt)}  ·  ${fmtTime(r.paidAt)}`, 13.5, 500, INK, 4);
  if (r.session) center(`Sesión ${r.session.number ?? ''}${r.session.treatment ? ` · ${r.session.treatment}` : ''}`, 13, 500, MUT, 2);

  rule(8);
  font(14, 500); c.fillStyle = INK; c.textAlign = 'left'; c.fillText('Paciente:', PAD + 2, y + 15); const pw = c.measureText('Paciente: ').width;
  if (r.patient?.code) { font(14, 800); c.fillText(r.patient.code, PAD + 2 + pw, y + 15); }
  font(16, 800); c.textAlign = 'right'; c.fillText(`${r.patient?.firstName ?? ''} ${r.patient?.lastName ?? ''}`.trim(), W - PAD - 2, y + 15); y += 24;
  rule(2);

  // Detalle del cobro (lo cobrado en este recibo)
  head('Detalle de este cobro'); rule(0);
  for (const l of r.lines ?? []) pair(l.concept, money(l.amount));
  rule(4); pair('Total cobrado', money(r.total), { bold: true, size: 17 });

  // Un bloque por paquete: qué incluye, pagos anteriores, este abono, total abonado y saldo
  for (const p of r.packages ?? []) {
    const rows = pts.filter((t) => t.saleNoteId === p.saleNoteId); const pk = rows.find((t) => t.package)?.package;
    rule(8);
    head(pk ? 'Paquete adquirido' : 'Tratamiento adquirido'); rule(0);
    font(17, 800); c.fillStyle = INK; c.textAlign = 'left'; const tl = wrap(c, p.name, W - PAD * 2 - 20); tl.forEach((l, i) => c.fillText(l, PAD + 2, y + 18 + i * 21)); y += tl.length * 21 + 4;
    const code = pk?.code ?? (rows.length === 1 ? rows[0].treatment?.code : ''); const id = ids?.get(p.saleNoteId);
    const sub = [code, id ? `Adquisición ID: ${id}` : ''].filter(Boolean).join('  ·  ');
    if (sub) { font(12.5, 500); c.fillStyle = MUT; c.fillText(sub, PAD + 2, y + 12); y += 20; }
    if (rows.length) {
      font(14.5, 500); c.fillStyle = INK; c.fillText('Incluye:', PAD + 2, y + 14); y += 24;
      for (const t of rows) {
        c.fillStyle = INK; c.beginPath(); c.arc(PAD + 12, y + 8, 3, 0, Math.PI * 2); c.fill();
        font(14, 500); const n = Number(t.totalSessions || 0);
        const ls = wrap(c, `${n} ${n === 1 ? 'sesión' : 'sesiones'} de ${t.treatment?.name}`, W - PAD * 2 - 30); ls.forEach((l, i) => c.fillText(l, PAD + 26, y + 13 + i * 18)); y += ls.length * 18 + 4;
      }
    }
    rule(6);
    pair('Total del paquete', money(p.price), { bold: true });
    // Pagos anteriores (historial) y el de este recibo
    const prev = p.payments.filter((x: any) => !x.current); const cur = p.payments.find((x: any) => x.current);
    if (prev.length) {
      y += 4; font(14, 800); c.fillStyle = INK; c.textAlign = 'left'; c.fillText('Pagos anteriores (historial)', PAD + 2, y + 14); y += 24;
      for (const x of prev) {
        pair(`Pago ${x.n} · ${dmy(x.paidAt)} · RP-${String(x.number ?? '').replace(/^\D+/, '')}`, money(x.amount), { size: 13, muted: true });
      }
    }
    if (cur) { y += 4; pair(`Pago ${cur.n} · este recibo`, money(cur.amount), { bold: true, size: 14 }); }
    rule(4);
    pair('Total abonado a esta fecha', money(p.paidToDate), { bold: true });
    if (Number(p.balanceAtDate) > 0.004) {
      y += 2; c.fillStyle = '#cdeee8'; c.beginPath(); (c as any).roundRect(PAD - 4, y, W - PAD * 2 + 8, 40, 8); c.fill();
      font(19, 800); c.fillStyle = INK; c.textAlign = 'left'; c.fillText('Saldo pendiente', PAD + 6, y + 27); c.textAlign = 'right'; c.fillText(money(p.balanceAtDate), W - PAD - 6, y + 27); y += 52;
    } else {
      y += 2; font(15, 800); c.fillStyle = '#14532d'; c.textAlign = 'left'; c.fillText('Paquete pagado por completo · sin saldo pendiente', PAD + 2, y + 16); y += 28;
    }
  }

  rule(2);
  const methods = [...new Set((r.lines ?? []).map((l: any) => L.method[l.method] ?? l.method).filter(Boolean))].join(' + ') || '—';
  font(14.5, 500); c.fillStyle = INK; c.textAlign = 'left'; c.fillText(`Método de pago: ${methods}`, PAD + 2, y + 20);
  const st = paymentStatus(r); font(13.5, 600); const tw = c.measureText(st.label).width + 28;
  c.fillStyle = st.bg; c.beginPath(); (c as any).roundRect(W - PAD - tw, y + 3, tw, 26, 7); c.fill(); c.fillStyle = st.fg; c.textAlign = 'center'; c.fillText(st.label, W - PAD - tw / 2, y + 21); y += 42;
  rule(2);
  font(15, 500, true); c.fillStyle = INK; c.textAlign = 'center'; c.fillText(`Gracias por confiar en ${co.name || 'nosotros'}.`, W / 2, y + 22); y += 44;

  const out = document.createElement('canvas'); out.width = W * SCALE; out.height = Math.ceil(y) * SCALE;
  out.getContext('2d')!.drawImage(tall, 0, 0);
  return out;
}
export { dmyD };
