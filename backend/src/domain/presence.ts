import { Body, Controller, Delete, ForbiddenException, Get, Injectable, Post, UseGuards } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { User } from '../entities';
import { AuthUser, CurrentUser, Perm } from '../common/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../common/guards';

/** Cada cliente envía un latido cada ~25 s; si pasan más de 70 s sin latido, el usuario figura desconectado. */
const ONLINE_MS = 70_000;
const DB_EVERY_MS = 60_000;

type Beat = { at: number; since: number; page: string; away: boolean; saved: number };

/** Presencia en tiempo real (en memoria: no escribe en la base de datos en cada latido). */
@Injectable()
export class PresenceService {
  private beats = new Map<string, Beat>();
  constructor(@InjectDataSource() private ds: DataSource) {}

  async ping(userId: string, page: string, away: boolean) {
    const now = Date.now(); const prev = this.beats.get(userId);
    // si hubo un corte largo, la «conexión» empieza de nuevo
    const since = prev && now - prev.at < ONLINE_MS ? prev.since : now;
    let saved = prev?.saved ?? 0;
    if (now - saved > DB_EVERY_MS) { saved = now; await this.ds.getRepository(User).update(userId, { lastSeenAt: new Date(now) }); }
    this.beats.set(userId, { at: now, since, page, away, saved });
  }
  leave(userId: string) { this.beats.delete(userId); }

  async list() {
    const now = Date.now();
    const users = await this.ds.getRepository(User).find({ where: { active: true }, relations: ['role'], order: { fullName: 'ASC' } });
    const rows = users.map((u) => {
      const b = this.beats.get(u.id); const on = !!b && now - b.at < ONLINE_MS;
      return {
        id: u.id, fullName: u.fullName, email: u.email, role: u.role?.name ?? '',
        state: !on ? 'offline' : b!.away ? 'away' : 'online',
        page: on ? b!.page : null, since: on ? new Date(b!.since).toISOString() : null,
        lastSeenAt: on ? new Date(b!.at).toISOString() : (u.lastSeenAt ?? u.lastLoginAt ?? null),
      };
    });
    const rank: Record<string, number> = { online: 0, away: 1, offline: 2 };
    rows.sort((a, b) => rank[a.state] - rank[b.state] || a.fullName.localeCompare(b.fullName));
    return { online: rows.filter((r) => r.state === 'online').length, away: rows.filter((r) => r.state === 'away').length, total: rows.length, users: rows };
  }
}

@Controller('presence')
export class PresenceController {
  constructor(private svc: PresenceService) {}

  /** Latido: lo envía cada usuario con sesión (solo registra su propia presencia). */
  @UseGuards(JwtAuthGuard) @Post('ping')
  async ping(@CurrentUser() u: AuthUser, @Body() b: { page?: string; away?: boolean }) {
    // solo se guarda el módulo (primer segmento de la ruta), nunca ids de pacientes
    const page = String(b?.page ?? '').split('?')[0].split('/').filter(Boolean)[0]?.toLowerCase().replace(/[^a-z-]/g, '').slice(0, 40) || 'dashboard';
    await this.svc.ping(u.id, page, !!b?.away);
    return { ok: true };
  }
  @UseGuards(JwtAuthGuard) @Delete()
  leave(@CurrentUser() u: AuthUser) { this.svc.leave(u.id); return { ok: true }; }

  /** Quién está en línea: solo el administrador. */
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Get() @Perm('users', 'view')
  list(@CurrentUser() u: AuthUser) {
    if (u.role !== 'Administrador') throw new ForbiddenException('Solo el administrador puede ver quién está en línea');
    return this.svc.list();
  }
}
