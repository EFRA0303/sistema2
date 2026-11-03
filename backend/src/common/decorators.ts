import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Action } from './permissions';

export const PERM_KEY = 'perm';
export const Perm = (module: string, action: Action) => SetMetadata(PERM_KEY, { module, action });

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  permissions: Record<string, string[]>;
}
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser =>
  ctx.switchToHttp().getRequest().user);
