import {
  Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, EntityManager, ILike, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import { Action } from './permissions';
import { Perm } from './decorators';
import { JwtAuthGuard, PermissionsGuard } from './guards';

export interface CrudOptions {
  /** módulo de permisos */
  module: string;
  relations?: string[];
  /** campos de búsqueda de texto (?search=) */
  search?: string[];
  /** búsqueda por número de código: «6», «000006» o «PAC-6» encuentran PAC-000006 (si no hay coincidencia, búsqueda normal) */
  codeSearch?: { field: string; prefix: string; pad: number };
  /** filtros por igualdad (?campo=valor) */
  filters?: string[];
  dateField?: string;                       // ?from= & ?to=
  order?: Record<string, 'ASC' | 'DESC'>;
  exclude?: Array<'create' | 'update' | 'delete'>;
  /** validación antes de eliminar (lanzar excepción para impedirlo) */
  beforeRemove?: (row: any, ctx: { manager: EntityManager }) => Promise<void> | void;
  /** transforma/valida el cuerpo antes de guardar */
  prepare?: (body: any, ctx: { mode: 'create' | 'update'; manager: EntityManager; existing?: any; user: any }) => Promise<any> | any;
}

const PROTECTED = ['id', 'createdAt', 'updatedAt', 'deletedAt'];

/**
 * Fábrica de controladores CRUD con permisos granulares, paginación, búsqueda y filtros.
 * Las rutas extra se agregan extendiendo la clase devuelta.
 */
export function CrudController(route: string, entity: any, opts: CrudOptions) {
  const { module } = opts;
  const exclude = opts.exclude ?? [];

  class CrudBase {
    constructor(@InjectRepository(entity) public repo: Repository<any>) {}

    async list(q: any) {
      const page = Math.max(1, parseInt(q.page) || 1);
      const limit = Math.min(1000, Math.max(1, parseInt(q.limit) || 100));
      const base: any = {};
      for (const f of opts.filters ?? []) if (q[f] !== undefined && q[f] !== '') base[f] = q[f];
      if (opts.dateField && (q.from || q.to)) {
        base[opts.dateField] = q.from && q.to ? Between(q.from, q.to) : q.from ? MoreThanOrEqual(q.from) : LessThanOrEqual(q.to);
      }
      let where: any = base;
      const fields = opts.search ?? [];
      const term = String(q.search ?? '').trim();
      if (term && fields.length) {
        const tokens = term.split(/\s+/).slice(0, 2);
        let combos: any[] = [{}];
        for (const t of tokens) {
          const next: any[] = [];
          for (const c of combos) for (const f of fields) next.push({ ...c, [f]: ILike(`%${t}%`) });
          combos = next;
        }
        where = combos.map((c) => ({ ...base, ...c }));
      }
      const cs = opts.codeSearch; const m = cs && term.match(new RegExp(`^(?:${cs.prefix}[\\s-]*)?(\\d{1,${cs.pad}})$`, 'i'));
      if (cs && m) {
        const code = `${cs.prefix}-${m[1].padStart(cs.pad, '0')}`;
        const byCode = await this.repo.findAndCount({ where: { ...base, [cs.field]: code }, relations: opts.relations, order: opts.order as any, skip: 0, take: limit });
        if (byCode[1] > 0) return { data: byCode[0], total: byCode[1], page: 1, limit };
        if (/^pac/i.test(term)) return { data: [], total: 0, page, limit };
      }
      const [data, total] = await this.repo.findAndCount({
        where, relations: opts.relations, order: opts.order as any, skip: (page - 1) * limit, take: limit,
      });
      return { data, total, page, limit };
    }

    async get(id: string) {
      const row = await this.repo.findOne({ where: { id }, relations: opts.relations });
      if (!row) throw new NotFoundException('Registro no encontrado');
      return row;
    }

    async create(body: any, req: any) {
      let data = { ...body };
      for (const k of PROTECTED) delete data[k];
      if (opts.prepare) data = (await opts.prepare(data, { mode: 'create', manager: this.repo.manager, user: req.user })) ?? data;
      const saved: any = await this.repo.save(this.repo.create(data));
      return this.get(saved.id);
    }

    async update(id: string, body: any, req: any) {
      const existing = await this.get(id);
      const before = JSON.parse(JSON.stringify(existing));
      let data = { ...body };
      for (const k of PROTECTED) delete data[k];
      if (opts.prepare) data = (await opts.prepare(data, { mode: 'update', manager: this.repo.manager, existing, user: req.user })) ?? data;
      const rel = new Set(this.repo.metadata.relations.map((r) => r.propertyName));
      for (const k of Object.keys(data)) if (rel.has(k)) delete data[k]; // relaciones se cambian por su *Id
      if (Object.keys(data).length) await this.repo.update(id, data);
      const after = await this.get(id);
      const diff: any = {};
      for (const k of Object.keys(data)) {
        if (JSON.stringify(before[k]) !== JSON.stringify((after as any)[k])) {
          diff[k] = k.toLowerCase().includes('password') ? '***' : { from: before[k] ?? null, to: (after as any)[k] ?? null };
        }
      }
      req.auditDiff = diff;
      return after;
    }

    async remove(id: string) {
      const row = await this.get(id);
      if (opts.beforeRemove) await opts.beforeRemove(row, { manager: this.repo.manager });
      if (this.repo.metadata.deleteDateColumn) await this.repo.softRemove(row);
      else await this.repo.remove(row);
      return { ok: true };
    }
  }

  Controller(route)(CrudBase);
  UseGuards(JwtAuthGuard, PermissionsGuard)(CrudBase);

  const proto = CrudBase.prototype;
  const wire = (name: string, http: (p?: string) => MethodDecorator, path: string, action: Action, params: ParameterDecorator[]) => {
    const desc = Object.getOwnPropertyDescriptor(proto, name)!;
    http(path)(proto, name, desc);
    Perm(module, action)(proto, name, desc);
    params.forEach((p, i) => p(proto, name, i));
    // Reflect de parámetros: Nest necesita los tipos de diseño
    Reflect.defineMetadata('design:paramtypes', params.map(() => Object), proto, name);
  };

  wire('list', Get, '', 'view', [Query()]);
  wire('get', Get, ':id', 'view', [Param('id')]);
  if (!exclude.includes('create')) wire('create', Post, '', 'create', [Body(), Req()]);
  if (!exclude.includes('update')) wire('update', Patch, ':id', 'edit', [Param('id'), Body(), Req()]);
  if (!exclude.includes('delete')) wire('remove', Delete, ':id', 'delete', [Param('id')]);

  return CrudBase;
}
