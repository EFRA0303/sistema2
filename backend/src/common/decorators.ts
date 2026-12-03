import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Action } from './permissions';

export const PERM_KEY = 'perm';
export const Perm = (module: string, action: Action) => SetMetadata(PERM_KEY, { module, action });

export interface AuthUser {
  id: string;
  email: string;
  username?: string | null;
  fullName: string;
  phone?: string | null;
  photoAt?: Date | null;
  role: string;
  patientId?: string | null;
  /** Fisioterapeuta vinculado a este usuario (si lo hay) */
  physiotherapistId?: string | null;
  permissions: Record<string, string[]>;
}
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser =>
  ctx.switchToHttp().getRequest().user);

/**
 * Si el usuario es un fisioterapeuta SIN permiso de ausencias (personal de recepción/administración sí lo tiene),
 * devuelve su propio id: solo puede programar y gestionar citas en su propio horario. null = sin restricción.
 */
export const ownPhysio = (u?: AuthUser | null) => (u?.physiotherapistId && !u.permissions?.absences?.includes('create') ? u.physiotherapistId : null);
