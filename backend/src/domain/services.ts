import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Payment, Product, Receipt, ProductBatch, SaleNote, StockMovement } from '../entities';

/** Fecha de hoy en La Paz (YYYY-MM-DD) */
const todayLocal = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());

const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class InventoryService {
  constructor(private ds: DataSource) {}

  async refreshStock(m: EntityManager, productId: string) {
    await m.query(
      `UPDATE productos SET stock_actual = (SELECT COALESCE(SUM(cantidad),0) FROM lotes_producto WHERE producto_id=$1) WHERE id=$1`,
      [productId],
    );
  }

  /** Asigna el código PRD-0001 a un producto que aún no lo tiene (p. ej. el recién creado en la carga inicial) */
  async ensureProductCode(m: EntityManager, product: Product) {
    if (product.code) return product.code;
    const [{ n }] = await m.query(`SELECT nextval('secuencia_codigo_producto')::int n`);
    product.code = `PRD-${String(n).padStart(4, '0')}`;
    await m.query(`UPDATE productos SET codigo = $1 WHERE id = $2`, [product.code, product.id]);
    return product.code;
  }

  /**
   * Entrada de stock. Con `batchId` suma a un lote existente del producto; si no, crea un lote nuevo
   * con código automático (código del producto + número: PRD-0001-L1, L2, L3…).
   */
  async addStock(m: EntityManager, p: { productId: string; quantity: number; batchId?: string; expiresAt?: string; supplier?: string; receivedAt?: string; unitCost?: number | string | null; reason?: string; userId?: string }) {
    if (!(Number(p.quantity) > 0)) throw new BadRequestException('La cantidad debe ser mayor a 0');
    const product = await m.findOneBy(Product, { id: p.productId });
    if (!product) throw new NotFoundException('Producto no encontrado');
    const hoy = todayLocal();
    const receivedAt = p.receivedAt || hoy;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedAt)) throw new BadRequestException('Fecha de ingreso inválida');
    if (receivedAt > hoy) throw new BadRequestException('La fecha de ingreso no puede ser futura');
    if (p.expiresAt && p.expiresAt < receivedAt) throw new BadRequestException('El vencimiento no puede ser anterior a la fecha de ingreso');
    const supplier = (p.supplier ?? '').trim().replace(/\s+/g, ' ');
    if (supplier.length > 80) throw new BadRequestException('El nombre del proveedor es demasiado largo (máximo 80 letras)');
    const rawCost = p.unitCost === undefined || p.unitCost === null || p.unitCost === '' ? null : Number(p.unitCost);
    if (rawCost !== null && (!Number.isFinite(rawCost) || rawCost < 0 || rawCost > 1e7)) throw new BadRequestException('El costo por unidad no es válido');
    const unitCost = rawCost === null ? null : Math.round(rawCost * 10000) / 10000;
    let batch: ProductBatch | null;
    if (p.batchId) {
      batch = await m.findOneBy(ProductBatch, { id: p.batchId, productId: p.productId });
      if (!batch) throw new NotFoundException('El lote elegido no pertenece a este producto');
      // Costo promedio ponderado entre lo que queda en el lote y lo que entra ahora
      if (unitCost !== null) {
        const q0 = Number(batch.quantity), q1 = Number(p.quantity);
        batch.unitCost = batch.unitCost == null || q0 <= 0 ? unitCost : Math.round(((q0 * Number(batch.unitCost) + q1 * unitCost) / (q0 + q1)) * 10000) / 10000;
      }
      batch.quantity = Number(batch.quantity) + Number(p.quantity);
    } else {
      const code = await this.ensureProductCode(m, product);
      const [{ n }] = await m.query(`WITH u AS (UPDATE productos SET contador_lotes = contador_lotes + 1 WHERE id = $1 RETURNING contador_lotes n) SELECT n FROM u`, [p.productId]);
      batch = m.create(ProductBatch, { productId: p.productId, lotCode: `${code}-L${n}`, expiresAt: p.expiresAt || (null as any), quantity: p.quantity, supplier: supplier || null, receivedAt, unitCost });
    }
    await m.save(batch);
    await m.query(`UPDATE productos SET aviso_agotarse_el = NULL, aviso_agotarse_por = NULL WHERE id = $1`, [p.productId]);   // la reposición cierra el aviso de «se está agotando»
    // Un ingreso con fecha pasada queda registrado en esa fecha (al mediodía), para que el historial y el saldo salgan en orden
    const when = receivedAt < hoy ? { createdAt: new Date(`${receivedAt}T12:00:00-04:00`) } : {};
    const mv = await m.save(m.create(StockMovement, { productId: p.productId, batchId: batch.id, type: 'in', quantity: p.quantity, reason: p.reason ?? 'Entrada', userId: p.userId, supplier: supplier || null, unitCost, ...when } as any));
    await this.refreshStock(m, p.productId);
    return { ...mv, batch };
  }

  /** Salida FEFO (primero vence, primero sale), salvo que se indique lote. No consume lotes vencidos. */
  async consume(m: EntityManager, p: { productId: string; quantity: number; batchId?: string; allowExpired?: boolean; reason?: string; sessionId?: string; saleNoteId?: string; userId?: string }) {
    const qty = Number(p.quantity);
    if (!(qty > 0)) throw new BadRequestException('La cantidad debe ser mayor a 0');
    const product = await m.findOneBy(Product, { id: p.productId });
    if (!product) throw new NotFoundException('Producto no encontrado');
    const qb = m.getRepository(ProductBatch).createQueryBuilder('b').setLock('pessimistic_write')
      .where('b.productId = :pid AND b.quantity > 0', { pid: p.productId })
      .orderBy('b.expiresAt', 'ASC', 'NULLS LAST');
    // Sesiones y ventas nunca usan lotes vencidos; solo una salida manual a un lote concreto puede darlo de baja
    if (!(p.allowExpired && p.batchId)) qb.andWhere('(b.expiresAt IS NULL OR b.expiresAt >= :today)', { today: today() });
    if (p.batchId) qb.andWhere('b.id = :bid', { bid: p.batchId });
    const batches = await qb.getMany();
    let remaining = qty;
    const used: { batchId: string; quantity: number }[] = [];
    for (const b of batches) {
      if (remaining <= 0) break;
      const take = Math.min(Number(b.quantity), remaining);
      b.quantity = Number(b.quantity) - take;
      await m.save(b);
      await m.save(m.create(StockMovement, { productId: p.productId, batchId: b.id, type: 'out', quantity: take, reason: p.reason ?? 'Salida', sessionId: p.sessionId, saleNoteId: p.saleNoteId ?? null, userId: p.userId, unitCost: b.unitCost ?? null }));
      used.push({ batchId: b.id, quantity: take });
      remaining -= take;
    }
    if (remaining > 0) throw new BadRequestException(`Stock insuficiente de "${product.name}" (faltan ${remaining} ${product.unit})`);
    await this.refreshStock(m, p.productId);
    return used;
  }

  /** Ajuste: fija la cantidad de un lote */
  async adjust(m: EntityManager, p: { batchId: string; quantity: number; reason?: string; userId?: string }) {
    const b = await m.findOneBy(ProductBatch, { id: p.batchId });
    if (!b) throw new NotFoundException('Lote no encontrado');
    if (p.quantity < 0) throw new BadRequestException('La cantidad no puede ser negativa');
    const diff = Number(p.quantity) - Number(b.quantity);
    b.quantity = Number(p.quantity);
    await m.save(b);
    const mv = await m.save(m.create(StockMovement, { productId: b.productId, batchId: b.id, type: 'adjust', quantity: diff, reason: p.reason ?? 'Ajuste de inventario', userId: p.userId, unitCost: b.unitCost ?? null }));
    await this.refreshStock(m, b.productId);
    return mv;
  }
}

@Injectable()
export class SalesService {
  /** Recalcula pagado, saldo y estado de la nota */
  async recalc(m: EntityManager, noteId: string) {
    const note = await m.findOneByOrFail(SaleNote, { id: noteId });
    const { sum } = await m.createQueryBuilder(Payment, 'p').select('COALESCE(SUM(p.amount),0)', 'sum').where('p.saleNoteId = :id', { id: noteId }).getRawOne();
    note.paid = Number(sum);
    note.balance = Math.round((Number(note.total) - note.paid) * 100) / 100;
    if (note.status !== 'cancelled') note.status = note.paid <= 0 ? 'pending' : note.balance <= 0 ? 'paid' : 'partial';
    return m.save(note);
  }

  async create(m: EntityManager, p: { patientId: string; concept: string; items: any[]; discount?: number; notes?: string; userId?: string; advance?: { amount: number; method?: string; reference?: string }; number?: string; receiptId?: string; sessionId?: string }) {
    if (!p.patientId) throw new BadRequestException('patientId es obligatorio');
    const items = (p.items ?? []).map((i) => ({ description: String(i.description ?? ''), quantity: Number(i.quantity ?? 1), unitPrice: Number(i.unitPrice ?? 0), ...(i.productId ? { productId: String(i.productId) } : {}) }));
    if (!items.length) throw new BadRequestException('El recibo de pago debe tener al menos un ítem');
    const subtotal = items.reduce((a, i) => a + i.quantity * i.unitPrice, 0);
    const discount = Math.max(0, Number(p.discount ?? 0));
    if (discount > subtotal) throw new BadRequestException('El descuento no puede superar el subtotal');
    const number = p.number ?? await this.nextNumber(m);
    const note = await m.save(m.create(SaleNote, {
      number, patientId: p.patientId, concept: p.concept || items[0].description,
      items, subtotal, discount, total: subtotal - discount, paid: 0, balance: subtotal - discount, status: 'pending',
      notes: p.notes, createdById: p.userId,
    }));
    if (p.advance && Number(p.advance.amount) > 0) await this.addPayment(m, note.id, p.advance, p.userId, { receiptId: p.receiptId, sessionId: p.sessionId });
    return this.recalc(m, note.id);
  }

  /** Siguiente código RP-######: lo comparten las compras y los recibos (una sola secuencia) */
  async nextNumber(m: EntityManager) { const [{ n }] = await m.query(`SELECT nextval('secuencia_nota_venta') n`); return 'RP-' + String(n).padStart(6, '0'); }

  /** Emite un recibo (vacío: se le agregan los pagos con addPayment) */
  async newReceipt(m: EntityManager, p: { patientId: string; sessionId?: string | null; userId?: string; number?: string; notes?: string }) {
    return m.save(m.create(Receipt, { number: p.number ?? await this.nextNumber(m), patientId: p.patientId, sessionId: p.sessionId ?? null, receivedById: p.userId, total: 0, notes: p.notes }));
  }

  /**
   * Registra un pago en la compra. Cada cobro genera su propio recibo; si se indica opt.receiptId el pago entra en ese recibo
   * (cobro con varias líneas: abono al paquete + producto). El primer pago de una compra conserva el N.º de la compra.
   */
  async addPayment(m: EntityManager, noteId: string, p: { amount: number; method?: string; reference?: string }, userId?: string, opt?: { receiptId?: string; sessionId?: string }) {
    const note = await m.findOne(SaleNote, { where: { id: noteId }, lock: { mode: 'pessimistic_write' } });
    if (!note) throw new NotFoundException('Recibo de pago no encontrado');
    if (note.status === 'cancelled') throw new ConflictException('El recibo de pago está anulado');
    const amount = Math.round(Number(p.amount) * 100) / 100;
    if (p.method && !['cash', 'qr'].includes(p.method)) throw new BadRequestException('La forma de pago debe ser Efectivo o QR');
    if (!(amount > 0)) throw new BadRequestException('El monto debe ser mayor a 0');
    if (amount > Number(note.balance) + 0.001) throw new BadRequestException(`El monto supera el saldo pendiente (${note.balance})`);
    const type = amount >= Number(note.balance) - 0.001 ? 'full' : Number(note.paid) > 0 ? 'partial' : 'advance';
    let receipt: Receipt;
    if (opt?.receiptId) receipt = await m.findOneByOrFail(Receipt, { id: opt.receiptId });
    else {
      const first = (await m.count(Payment, { where: { saleNoteId: noteId } as any })) === 0 && /^RP-\d+$/.test(note.number) && (await m.count(Receipt, { where: { number: note.number } as any })) === 0;
      receipt = await this.newReceipt(m, { patientId: note.patientId, sessionId: opt?.sessionId, userId, number: first ? note.number : undefined });
    }
    await m.save(m.create(Payment, { saleNoteId: noteId, amount, method: p.method || 'cash', type, reference: p.reference, receivedById: userId, receiptId: receipt.id, receiptNumber: Number(receipt.number.slice(3)) }));
    receipt.total = Math.round((Number(receipt.total) + amount) * 100) / 100;
    await m.save(receipt);
    return this.recalc(m, noteId);
  }
}

export const SEQUENCES_SQL = [
  `CREATE SEQUENCE IF NOT EXISTS secuencia_codigo_paciente START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_nota_venta START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_codigo_tratamiento START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_codigo_paquete START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_codigo_paquete_personalizado START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_recibo START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_egreso START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_codigo_categoria START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_codigo_promocion START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_codigo_producto START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_codigo_cat_producto START 1`,
  `CREATE SEQUENCE IF NOT EXISTS secuencia_codigo_valoracion START 1`,
  // Sigla de los recibos de pago: NV- → RP- (idempotente; solo si la tabla ya existe)
  `DO $$ BEGIN IF to_regclass('notas_venta') IS NOT NULL THEN UPDATE notas_venta SET numero = 'RP-' || substr(numero, 4) WHERE numero LIKE 'NV-%'; END IF; END $$`,
  // Recibos de pago (uno por cada cobro): tabla y vínculo de cada pago con su recibo (idempotente; sirve con DB_SYNC=false)
  `CREATE TABLE IF NOT EXISTS recibos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
     numero varchar NOT NULL UNIQUE, paciente_id uuid NOT NULL REFERENCES pacientes(id), sesion_id uuid, pagado_el timestamptz NOT NULL DEFAULT now(), total numeric(12,2) NOT NULL DEFAULT 0, recibido_por_id uuid, notas text)`,
  `DO $$ BEGIN IF to_regclass('pagos') IS NOT NULL THEN ALTER TABLE pagos ADD COLUMN IF NOT EXISTS recibo_id uuid; END IF; END $$`,
  // Citas: historial de reprogramaciones (para ver las fechas anteriores de cada cita)
  `DO $$ BEGIN IF to_regclass('citas') IS NOT NULL THEN ALTER TABLE citas ADD COLUMN IF NOT EXISTS historial_reprogramaciones jsonb NOT NULL DEFAULT '[]'; END IF; END $$`,
  // Medidas y evolución por compra: cada medición puede quedar ligada a una compra, a la sesión donde se tomó y a sus fotos (idempotente)
  `DO $$ BEGIN IF to_regclass('medidas_corporales') IS NOT NULL THEN
     ALTER TABLE medidas_corporales ADD COLUMN IF NOT EXISTS nota_venta_id uuid, ADD COLUMN IF NOT EXISTS sesion_id uuid,
       ADD COLUMN IF NOT EXISTS clase varchar(20) NOT NULL DEFAULT 'measure', ADD COLUMN IF NOT EXISTS fotos jsonb NOT NULL DEFAULT '{}';
     CREATE INDEX IF NOT EXISTS idx_medidas_nota_venta ON medidas_corporales (nota_venta_id);
   END IF; END $$`,
  // Medidas que vinieron de una valoración y quedaron en «otras» aunque tienen columna propia: se pasan a su columna (idempotente)
  `DO $$ DECLARE r record; BEGIN IF to_regclass('medidas_corporales') IS NOT NULL THEN
     FOR r IN SELECT * FROM (VALUES ('cintura','Cintura'),('abdomen','Abdomen'),('cadera','Cadera'),('brazos','Brazos'),('piernas','Piernas')) v(col,nombre) LOOP
       EXECUTE format('UPDATE medidas_corporales SET %I = (extra->>%L)::numeric, extra = extra - %L WHERE notas = %L AND %I IS NULL AND extra ? %L AND (extra->>%L) ~ %L',
         r.col, r.nombre, r.nombre, 'Registrada desde una valoración', r.col, r.nombre, r.nombre, '^-?[0-9.]+$');
     END LOOP; END IF; END $$`,
];
