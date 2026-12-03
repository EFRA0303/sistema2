import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { PERM_KEY } from './decorators';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  /** Rutas que puede usar una cuenta de paciente: su portal, su sesión/perfil, presencia y su foto. Todo lo demás se rechaza. */
  private static PATIENT_OK = [/^\/(api\/)?portal(\/|$)/, /^\/(api\/)?auth(\/|$)/, /^\/(api\/)?presence(\/|$)/, /^\/(api\/)?avatars\/(my|users|physiotherapists)(\/|$)/];
  async canActivate(ctx: ExecutionContext) {
    const ok = (await super.canActivate(ctx)) as boolean;
    const req = ctx.switchToHttp().getRequest();
    if (ok && req.user?.role === 'Paciente') {
      const path = String(req.originalUrl ?? req.url).split('?')[0];
      if (!JwtAuthGuard.PATIENT_OK.some((r) => r.test(path))) throw new ForbiddenException('Su cuenta de paciente solo puede usar el portal');
    }
    return ok;
  }
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(ctx: ExecutionContext): boolean {
    const p = this.reflector.get<{ module: string; action: string }>(PERM_KEY, ctx.getHandler());
    if (!p) return true;
    const user = ctx.switchToHttp().getRequest().user;
    if (!user?.permissions?.[p.module]?.includes(p.action)) {
      throw new ForbiddenException(`No tiene permiso para esta acción (${p.module}:${p.action})`);
    }
    return true;
  }
}
