import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Payment, Product, ProductBatch, SaleNote, StockMovement } from '../entities';

const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class InventoryService {
  constructor(private ds: DataSource) {}

  async refreshStock(m: EntityManager, productId: string) {
    await m.query(
      `UPDATE products SET "currentStock" = (SELECT COALESCE(SUM(quantity),0) FROM product_batches WHERE "productId"=$1) WHERE id=$1`,
      [productId],
    );
  }

  /** Entrada: crea el lote si no existe o suma al existente */
  async addStock(m: EntityManager, p: { productId: string; quantity: number; lotCode: string; expiresAt?: string; reason?: string; userId?: string }) {
    if (!(p.quantity > 0)) throw new BadRequestException('La cantidad debe ser mayor a 0');
    if (!p.lotCode) throw new BadRequestException('El lote es obligatorio');
    const product = await m.findOneBy(Product, { id: p.productId });
    if (!product) throw new NotFoundException('Producto no encontrado');
    let batch = await m.findOneBy(ProductBatch, { productId: p.productId, lotCode: p.lotCode });
    if (batch) {
      batch.quantity = Number(batch.quantity) + Number(p.quantity);
      if (p.expiresAt) batch.expiresAt = p.expiresAt;
    } else {
      batch = m.create(ProductBatch, { productId: p.productId, lotCode: p.lotCode, expiresAt: p.expiresAt || (null as any), quantity: p.quantity });
    }
    await m.save(batch);
    const mv = await m.save(m.create(StockMovement, { productId: p.productId, batchId: batch.id, type: 'in', quantity: p.quantity, reason: p.reason ?? 'Entrada', userId: p.userId }));
    await this.refreshStock(m, p.productId);
    return mv;
  }

  /** Salida FEFO (primero vence, primero sale), salvo que se indique lote. No consume lotes vencidos. */
  async consume(m: EntityManager, p: { productId: string; quantity: number; batchId?: string; reason?: string; sessionId?: string; userId?: string }) {
    const qty = Number(p.quantity);
    if (!(qty > 0)) throw new BadRequestException('La cantidad debe ser mayor a 0');
    const product = await m.findOneBy(Product, { id: p.productId });
    if (!product) throw new NotFoundException('Producto no encontrado');
    const qb = m.getRepository(ProductBatch).createQueryBuilder('b').setLock('pessimistic_write')
      .where('b.productId = :pid AND b.quantity > 0', { pid: p.productId })
      .andWhere('(b.expiresAt IS NULL OR b.expiresAt >= :today)', { today: today() })
      .orderBy('b.expiresAt', 'ASC', 'NULLS LAST');
    if (p.batchId) qb.andWhere('b.id = :bid', { bid: p.batchId });
    const batches = await qb.getMany();
    let remaining = qty;
    const used: { batchId: string; quantity: number }[] = [];
    for (const b of batches) {
      if (remaining <= 0) break;
      const take = Math.min(Number(b.quantity), remaining);
      b.quantity = Number(b.quantity) - take;
      await m.save(b);
      await m.save(m.create(StockMovement, { productId: p.productId, batchId: b.id, type: 'out', quantity: take, reason: p.reason ?? 'Salida', sessionId: p.sessionId, userId: p.userId }));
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
    const mv = await m.save(m.create(StockMovement, { productId: b.productId, batchId: b.id, type: 'adjust', quantity: diff, reason: p.reason ?? 'Ajuste de inventario', userId: p.userId }));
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

  async create(m: EntityManager, p: { patientId: string; concept: string; items: any[]; discount?: number; notes?: string; userId?: string; advance?: { amount: number; method?: string; reference?: string } }) {
    if (!p.patientId) throw new BadRequestException('patientId es obligatorio');
    const items = (p.items ?? []).map((i) => ({ description: String(i.description ?? ''), quantity: Number(i.quantity ?? 1), unitPrice: Number(i.unitPrice ?? 0) }));
    if (!items.length) throw new BadRequestException('La nota debe tener al menos un ítem');
    const subtotal = items.reduce((a, i) => a + i.quantity * i.unitPrice, 0);
    const discount = Math.max(0, Number(p.discount ?? 0));
    if (discount > subtotal) throw new BadRequestException('El descuento no puede superar el subtotal');
    const [{ n }] = await m.query(`SELECT nextval('sale_note_seq') n`);
    const note = await m.save(m.create(SaleNote, {
      number: 'NV-' + String(n).padStart(6, '0'), patientId: p.patientId, concept: p.concept || items[0].description,
      items, subtotal, discount, total: subtotal - discount, paid: 0, balance: subtotal - discount, status: 'pending',
      notes: p.notes, createdById: p.userId,
    }));
    if (p.advance && Number(p.advance.amount) > 0) await this.addPayment(m, note.id, p.advance, p.userId);
    return this.recalc(m, note.id);
  }

  async addPayment(m: EntityManager, noteId: string, p: { amount: number; method?: string; reference?: string }, userId?: string) {
    const note = await m.findOne(SaleNote, { where: { id: noteId }, lock: { mode: 'pessimistic_write' } });
    if (!note) throw new NotFoundException('Nota de venta no encontrada');
    if (note.status === 'cancelled') throw new ConflictException('La nota está anulada');
    const amount = Math.round(Number(p.amount) * 100) / 100;
    if (!(amount > 0)) throw new BadRequestException('El monto debe ser mayor a 0');
    if (amount > Number(note.balance) + 0.001) throw new BadRequestException(`El monto supera el saldo pendiente (${note.balance})`);
    const type = amount >= Number(note.balance) - 0.001 ? (Number(note.paid) > 0 ? 'full' : 'full') : Number(note.paid) > 0 ? 'partial' : 'advance';
    await m.save(m.create(Payment, { saleNoteId: noteId, amount, method: p.method || 'cash', type, reference: p.reference, receivedById: userId }));
    return this.recalc(m, noteId);
  }
}

export const SEQUENCES_SQL = [
  `CREATE SEQUENCE IF NOT EXISTS patient_code_seq START 1`,
  `CREATE SEQUENCE IF NOT EXISTS sale_note_seq START 1`,
];
