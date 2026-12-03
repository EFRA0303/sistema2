import { BadRequestException, Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Perm } from '../common/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../common/guards';
import { Company, Patient, Payment, PatientTreatment, SaleNote } from '../entities';

const TZ = 'America/La_Paz';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: any) => (typeof v === 'string' && DAY.test(v) ? v : null);
const r2 = (n: any) => Math.round((Number(n) || 0) * 100) / 100;

/** Todos los pagos recibidos (un recibo por pago), con el acumulado y el saldo de su operación. */
const INCOME_SQL = `
  SELECT * FROM (
    SELECT p.id, p.numero_recibo "receiptNumber", p.pagado_el "paidAt", (p.pagado_el AT TIME ZONE '${TZ}')::date::text "day",
      p.monto::float amount, p.metodo method, p.referencia reference,
      nv.id "saleNoteId", nv.numero operation, nv.concepto concept, nv.total::float total, nv.estado "noteStatus", nv.items items, nv.descuento::float discount,
      pa.id "patientId", pa.codigo "patientCode", pa.nombres || ' ' || pa.apellidos patient,
      SUM(p.monto) OVER (PARTITION BY p.nota_venta_id ORDER BY p.pagado_el, p."createdAt", p.id)::float "paidAccum",
      COALESCE(
        (SELECT string_agg(DISTINCT f.nombre_completo, ', ') FROM tratamientos_paciente tp JOIN sesiones s ON s.tratamiento_paciente_id = tp.id JOIN fisioterapeutas f ON f.id = s.fisioterapeuta_id WHERE tp.nota_venta_id = nv.id),
        (SELECT f.nombre_completo FROM citas c JOIN fisioterapeutas f ON f.id = c.fisioterapeuta_id
           WHERE c.paciente_id = nv.paciente_id AND c.estado <> 'cancelled' AND c.tratamiento_id IN (SELECT tratamiento_id FROM tratamientos_paciente WHERE nota_venta_id = nv.id)
           ORDER BY abs(extract(epoch FROM (c.inicio - p.pagado_el))) LIMIT 1)
      ) professional
    FROM pagos p JOIN notas_venta nv ON nv.id = p.nota_venta_id JOIN pacientes pa ON pa.id = nv.paciente_id
  ) x`;

@Controller('accounting')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AccountingController {
  constructor(private ds: DataSource) {}

  /** INGRESOS: recibo, fecha, paciente, servicio, profesional, total, pagado, método, acumulado, pendiente y N.º de operación. */
  @Get('income') @Perm('accounting', 'view')
  async income(@Query() q: any) {
    const from = day(q.from), to = day(q.to); const term = String(q.search ?? '').trim();
    const rows: any[] = await this.ds.query(
      `${INCOME_SQL} WHERE ($1::date IS NULL OR x.day::date >= $1) AND ($2::date IS NULL OR x.day::date <= $2) AND ($3::text IS NULL OR x.method = $3)
        AND ($4::boolean OR x."noteStatus" <> 'cancelled')
        AND ($5::text IS NULL OR x.patient ILIKE $5 OR x.operation ILIKE $5 OR x.concept ILIKE $5 OR x."patientCode" ILIKE $5 OR x."receiptNumber"::text = $6)
        ORDER BY x."paidAt" DESC, x."receiptNumber" DESC LIMIT 2000`,
      [from, to, q.method || null, q.cancelled === 'true', term ? `%${term}%` : null, term.replace(/^0+/, '')],
    );
    const data = rows.map((r) => ({ ...r, pending: r2(r.total - r.paidAccum) }));
    const live = data.filter((r) => r.noteStatus !== 'cancelled');
    const byMethod: Record<string, number> = {};
    for (const r of live) byMethod[r.method] = r2((byMethod[r.method] ?? 0) + r.amount);
    return { data, totals: { count: live.length, amount: r2(live.reduce((a, r) => a + r.amount, 0)), byMethod } };
  }

  /** Datos completos de un recibo: empresa, pago, operación, seguimiento de sesiones e historial de pagos. */
  @Get('income/:id/receipt') @Perm('accounting', 'view')
  receiptAcc(@Param('id') id: string) { return this.receipt(id); }

  /** El mismo recibo para quien cobra (recepción): basta el permiso de ver recibos de pago. */
  @Get('receipt/:id') @Perm('sales', 'view')
  async receipt(@Param('id') id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('Recibo no válido');
    const [pay] = await this.ds.query(`${INCOME_SQL} WHERE x.id = $1`, [id]);
    if (!pay) throw new NotFoundException('Recibo no encontrado');
    const [history, treatments, [company]] = await Promise.all([
      this.ds.query(`SELECT x."receiptNumber", x."paidAt", x.amount, x.method, x."paidAccum" FROM (${INCOME_SQL}) x WHERE x."saleNoteId" = $1 ORDER BY x."paidAt", x."receiptNumber"`, [pay.saleNoteId]),
      this.ds.query(
        `SELECT t.nombre "name", tp.sesiones_totales "total", tp.sesiones_usadas "used", tp.vence_el::text "expiresAt",
           (SELECT MAX(s.fecha_sesion) FROM sesiones s WHERE s.tratamiento_paciente_id = tp.id) "lastSessionAt"
         FROM tratamientos_paciente tp JOIN tratamientos t ON t.id = tp.tratamiento_id WHERE tp.nota_venta_id = $1 ORDER BY t.nombre`, [pay.saleNoteId]),
      this.ds.getRepository(Company).find({ take: 1 }),
    ]);
    return {
      ...pay, pending: r2(pay.total - pay.paidAccum), history: history.map((h: any) => ({ ...h, pending: r2(pay.total - h.paidAccum) })), treatments,
      company: company ? { name: company.name, legalName: company.legalName, taxId: company.taxId, address: company.address, phone1: company.phone1, phone2: company.phone2, whatsapp: company.whatsapp, subtitle: company.subtitle } : null,
    };
  }

  /** COMPROBANTE DE COMPRA (paquete o tratamiento adquirido): datos para armar la imagen, el PDF y el mensaje de WhatsApp. */
  @Get('purchase/:saleNoteId') @Perm('sales', 'view')
  async purchase(@Param('saleNoteId') id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('Compra no válida');
    const note = await this.ds.getRepository(SaleNote).findOne({ where: { id }, relations: ['payments'] });
    if (!note) throw new NotFoundException('Compra no encontrada');
    const [patient, pts, company, [{ n }]] = await Promise.all([
      this.ds.getRepository(Patient).findOneBy({ id: note.patientId }),
      this.ds.getRepository(PatientTreatment).find({ where: { saleNoteId: id }, relations: ['treatment', 'package'], order: { createdAt: 'ASC' } }),
      this.ds.getRepository(Company).find({ take: 1 }),
      this.ds.query(`SELECT COUNT(*)::int n FROM notas_venta nv WHERE nv.paciente_id = $1 AND nv."createdAt" <= $2 AND EXISTS (SELECT 1 FROM tratamientos_paciente tp WHERE tp.nota_venta_id = nv.id)`, [note.patientId, note.createdAt]),
    ]);
    const co = company[0]; const pk = pts.find((x) => x.package)?.package;
    const pays = [...(note.payments ?? [])].sort((a, b) => +new Date(a.paidAt) - +new Date(b.paidAt));
    return {
      id: note.id, number: note.number, adquisicion: Math.max(1, n), createdAt: note.createdAt, soldOn: note.soldOn, concept: note.concept, status: note.status,
      subtotal: r2(note.subtotal), discount: r2(note.discount), total: r2(note.total), paid: r2(note.paid), balance: r2(note.balance),
      patient: patient ? { id: patient.id, code: patient.code, name: `${patient.firstName} ${patient.lastName}`.trim(), phone: patient.phone } : null,
      package: pk ? { code: (pk as any).code ?? null, name: String(pk.name).split(' · ')[0] } : null,
      treatments: pts.map((x) => ({ name: x.treatment?.name, code: x.treatment?.code ?? null, total: x.totalSessions, used: x.usedSessions, startDate: x.startDate, expiresAt: x.expiresAt })),
      payments: pays.map((p: Payment) => ({ amount: r2(p.amount), method: p.method, paidAt: p.paidAt, receiptNumber: p.receiptNumber })),
      company: co ? { name: co.name, legalName: co.legalName, taxId: co.taxId, address: co.address, phone1: co.phone1, phone2: co.phone2, whatsapp: co.whatsapp, subtitle: co.subtitle } : null,
    };
  }

  /** ESTADO DE CUENTAS: una fila por operación (recibo de pago) con lo cobrado, la deuda y el último pago. */
  @Get('accounts') @Perm('accounting', 'view')
  async accounts(@Query() q: any) {
    const term = String(q.search ?? '').trim();
    const st = q.status === 'pending' || q.status === 'paid' ? q.status : null;
    const data: any[] = await this.ds.query(
      `SELECT nv.id, nv.numero operation, nv.vendida_el::text "soldOn", nv.concepto concept, nv.total::float total, nv.pagado::float paid, nv.saldo::float balance, nv.estado status,
         pa.id "patientId", pa.codigo "patientCode", pa.nombres || ' ' || pa.apellidos patient,
         (SELECT MAX(p.pagado_el) FROM pagos p WHERE p.nota_venta_id = nv.id) "lastPaidAt",
         (SELECT COUNT(*)::int FROM pagos p WHERE p.nota_venta_id = nv.id) payments
       FROM notas_venta nv JOIN pacientes pa ON pa.id = nv.paciente_id
       WHERE nv.estado <> 'cancelled'
         AND ($1::text IS NULL OR ($1 = 'pending' AND nv.saldo > 0) OR ($1 = 'paid' AND nv.saldo <= 0))
         AND ($2::text IS NULL OR pa.nombres || ' ' || pa.apellidos ILIKE $2 OR nv.numero ILIKE $2 OR nv.concepto ILIKE $2 OR pa.codigo ILIKE $2)
         AND ($3::date IS NULL OR nv.vendida_el >= $3) AND ($4::date IS NULL OR nv.vendida_el <= $4)
       ORDER BY (nv.saldo > 0) DESC, nv.vendida_el DESC, nv.numero DESC LIMIT 2000`,
      [st, term ? `%${term}%` : null, day(q.from), day(q.to)],
    );
    const sum = (k: string) => r2(data.reduce((a, r) => a + r[k], 0));
    return { data, totals: { count: data.length, total: sum('total'), paid: sum('paid'), balance: sum('balance'), debtors: new Set(data.filter((r) => r.balance > 0).map((r) => r.patientId)).size } };
  }

  /**
   * POR COBRAR: una fila por PACIENTE con saldo pendiente y, dentro, cada operación que debe.
   * Lo ve quien cobra (permiso de recibos de pago), aunque no tenga acceso a Contabilidad.
   */
  @Get('receivables') @Perm('sales', 'view')
  async receivables() {
    const rows: any[] = await this.ds.query(
      `SELECT nv.id, nv.numero operation, nv.vendida_el::text "soldOn", nv.concepto concept, nv.total::float total, nv.pagado::float paid, nv.saldo::float balance,
         (CURRENT_DATE - nv.vendida_el)::int days,
         (SELECT MAX(p.pagado_el) FROM pagos p WHERE p.nota_venta_id = nv.id) "lastPaidAt",
         pa.id "patientId", pa.codigo "patientCode", pa.nombres "firstName", pa.apellidos "lastName", pa.telefono phone, pa.foto_el "photoAt"
       FROM notas_venta nv JOIN pacientes pa ON pa.id = nv.paciente_id
       WHERE nv.estado <> 'cancelled' AND nv.saldo > 0 ORDER BY nv.vendida_el, nv.numero`);
    const map = new Map<string, any>();
    for (const r of rows) {
      let g = map.get(r.patientId);
      if (!g) map.set(r.patientId, (g = { patientId: r.patientId, patientCode: r.patientCode, firstName: r.firstName, lastName: r.lastName, patient: `${r.firstName} ${r.lastName}`, phone: r.phone, photoAt: r.photoAt, debt: 0, days: 0, lastPaidAt: null, notes: [] }));
      g.debt = r2(g.debt + r.balance); g.days = Math.max(g.days, r.days);
      if (r.lastPaidAt && (!g.lastPaidAt || r.lastPaidAt > g.lastPaidAt)) g.lastPaidAt = r.lastPaidAt;
      g.notes.push({ id: r.id, operation: r.operation, soldOn: r.soldOn, concept: r.concept, total: r.total, paid: r.paid, balance: r.balance, days: r.days, lastPaidAt: r.lastPaidAt, patient: `${r.firstName} ${r.lastName}` });
    }
    const data = [...map.values()].sort((x, y) => y.debt - x.debt);
    const old = data.filter((g) => g.days > 30);
    return {
      data,
      totals: { debt: r2(data.reduce((s, g) => s + g.debt, 0)), patients: data.length, operations: rows.length,
        over30: r2(old.reduce((s, g) => s + g.notes.filter((n: any) => n.days > 30).reduce((t: number, n: any) => t + n.balance, 0), 0)), over30Patients: old.length,
        top: data[0] ? { patient: data[0].patient, debt: data[0].debt } : null },
    };
  }

  /** RESUMEN / CAJA: por cada día del mes → ingresos, egresos, ganancia, por forma de pago y saldo acumulado. */
  @Get('summary') @Perm('accounting', 'view')
  async summary(@Query('month') month: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) throw new BadRequestException('Mes no válido (use AAAA-MM)');
    const first = `${month}-01`;
    const INC = `FROM pagos p JOIN notas_venta nv ON nv.id = p.nota_venta_id AND nv.estado <> 'cancelled'`;
    const D = `(p.pagado_el AT TIME ZONE '${TZ}')::date`;
    const [days, [open], cats, [recv], [pay]] = await Promise.all([
      this.ds.query(
        `WITH d AS (SELECT generate_series($1::date, ($1::date + interval '1 month' - interval '1 day')::date, interval '1 day')::date dia),
           i AS (SELECT ${D} dia, SUM(p.monto) total, SUM(p.monto) FILTER (WHERE p.metodo = 'cash') cash, SUM(p.monto) FILTER (WHERE p.metodo IN ('qr','transfer')) qr, SUM(p.monto) FILTER (WHERE p.metodo NOT IN ('cash','qr','transfer')) other, COUNT(*) n ${INC} GROUP BY 1),
           e AS (SELECT fecha_gasto dia, SUM(pagado) total, SUM(pagado) FILTER (WHERE metodo = 'cash') cash, SUM(pagado) FILTER (WHERE metodo IN ('qr','transfer')) qr, COUNT(*) n FROM egresos GROUP BY 1)
         SELECT d.dia::text "day", COALESCE(i.total,0)::float income, COALESCE(e.total,0)::float expense, COALESCE(i.cash,0)::float "cashIn", COALESCE(i.qr,0)::float "qrIn", COALESCE(i.other,0)::float "otherIn",
           COALESCE(e.cash,0)::float "cashOut", COALESCE(e.qr,0)::float "qrOut", COALESCE(i.n,0)::int receipts, COALESCE(e.n,0)::int expenses
         FROM d LEFT JOIN i ON i.dia = d.dia LEFT JOIN e ON e.dia = d.dia ORDER BY d.dia`, [first]),
      this.ds.query(`SELECT (COALESCE((SELECT SUM(p.monto) ${INC} WHERE ${D} < $1::date),0) - COALESCE((SELECT SUM(pagado) FROM egresos WHERE fecha_gasto < $1::date),0))::float opening`, [first]),
      this.ds.query(`SELECT categoria category, SUM(pagado)::float paid, SUM(total)::float total, COUNT(*)::int n FROM egresos WHERE fecha_gasto >= $1::date AND fecha_gasto < ($1::date + interval '1 month') GROUP BY 1 ORDER BY 2 DESC`, [first]),
      this.ds.query(`SELECT COALESCE(SUM(saldo),0)::float v FROM notas_venta WHERE estado <> 'cancelled' AND saldo > 0`),
      this.ds.query(`SELECT COALESCE(SUM(saldo),0)::float v FROM egresos WHERE saldo > 0`),
    ]);
    let run = r2(open.opening);
    const rows = days.map((d: any) => { const profit = r2(d.income - d.expense); run = r2(run + profit); return { ...d, profit, balance: run }; });
    const sum = (k: string) => r2(rows.reduce((a: number, r: any) => a + r[k], 0));
    const income = sum('income'), expense = sum('expense');
    return {
      month, days: rows, categories: cats,
      totals: { opening: r2(open.opening), income, expense, profit: r2(income - expense), closing: r2(open.opening + income - expense), cashIn: sum('cashIn'), qrIn: sum('qrIn'), otherIn: sum('otherIn'), receivable: r2(recv.v), payable: r2(pay.v) },
    };
  }

  /** Categorías de egresos ya usadas (para sugerirlas al registrar). */
  @Get('expense-categories') @Perm('accounting', 'view')
  async categories() {
    const rows: { c: string }[] = await this.ds.query(`SELECT DISTINCT categoria c FROM egresos WHERE categoria IS NOT NULL AND categoria <> '' ORDER BY 1`);
    const base = ['Insumos', 'Servicio básico', 'Alquiler', 'Sueldos', 'Mantenimiento', 'Publicidad', 'Impuestos', 'Equipos', 'Otros'];
    return [...new Set([...base, ...rows.map((r) => r.c)])];
  }
}
