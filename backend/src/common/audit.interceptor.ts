import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { tap } from 'rxjs';
import { AuditLog } from '../entities';

const SECRET_KEYS = ['password', 'passwordHash', 'token'];
function clean(o: any): any {
  if (!o || typeof o !== 'object') return o;
  const out: any = Array.isArray(o) ? [] : {};
  for (const k of Object.keys(o)) out[k] = SECRET_KEYS.includes(k) ? '***' : o[k];
  return out;
}

/** Registra creaciones, modificaciones (con diff), eliminaciones y consultas de expedientes. */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(@InjectRepository(AuditLog) private repo: Repository<AuditLog>) {}

  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest();
    const url: string = req.originalUrl || req.url;
    const isMut = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const isView = req.method === 'GET' && /\/patients\/[0-9a-f-]{36}\/expediente/.test(url);
    if ((!isMut && !isView) || url.includes('/auth/') || url.includes('/presence')) return next.handle(); // el latido de presencia no es una acción auditable

    return next.handle().pipe(
      tap((res) => {
        const parts = url.split('?')[0].replace(/^\/api\//, '').split('/');
        const action = isView ? 'view' : req.method === 'POST' ? 'create' : req.method === 'DELETE' ? 'delete' : 'update';
        const detail: any = { method: req.method, path: '/' + parts.join('/') };
        if (req.auditDiff) detail.changes = req.auditDiff;
        else if (isMut && req.body && !url.includes('/upload')) detail.body = clean(req.body);
        this.repo
          .insert({
            userId: req.user?.id ?? null,
            userEmail: req.user?.email ?? null,
            action,
            entity: parts[0],
            entityId: req.params?.id ?? res?.id ?? null,
            detail,
            ip: req.ip,
          })
          .catch((e) => console.error('audit error', e.message));
      }),
    );
  }
}
