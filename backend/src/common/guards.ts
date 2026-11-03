import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { PERM_KEY } from './decorators';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}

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
