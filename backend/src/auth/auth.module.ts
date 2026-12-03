import { BadRequestException, Controller, Get, HttpCode, HttpException, HttpStatus, Injectable, Module, Post, Patch, Body, Req, UnauthorizedException, UseGuards, Global } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule, PassportStrategy } from '@nestjs/passport';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';
import * as bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { AuditLog, Company, PasswordReset, Physiotherapist, User } from '../entities';
import { ACTIONS, MODULES } from '../common/permissions';
import { MailerService, resetCodeEmail, resetDoneEmail } from './mailer';
import { AuthUser, CurrentUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/guards';

export const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

class LoginDto {
  /** Correo o nombre de usuario */
  @IsOptional() @IsString() @MaxLength(150) identifier?: string;
  /** Compatibilidad: versiones anteriores enviaban `email` */
  @IsOptional() @IsString() @MaxLength(150) email?: string;
  @IsString() @MinLength(1) password: string;
}

class ForgotDto { @IsString() @MinLength(1) @MaxLength(150) identifier: string; }
class VerifyCodeDto {
  @IsString() @MinLength(1) @MaxLength(150) identifier: string;
  @IsString() @Matches(/^\d{6}$/, { message: 'El código debe tener 6 dígitos' }) code: string;
}
class ResetDto {
  @IsString() @MinLength(10) resetToken: string;
  @IsString() @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' }) @MaxLength(100) newPassword: string;
}

/** Recuperación de contraseña: parámetros de seguridad */
const RESET_CODE_MINUTES = 10;       // vigencia del código
const RESET_TOKEN_MINUTES = 10;      // vigencia del JWT de cambio (tras validar el código)
const RESET_MAX_ATTEMPTS = 5;        // intentos por código
const RESET_MAX_PER_WINDOW = 3;      // códigos por usuario en 15 min
/** Intentos de contraseña fallidos seguidos antes de bloquear la cuenta */
const MAX_ATTEMPTS = 5;
const RESET_COOLDOWN_SECONDS = 60;   // espera entre solicitudes
/** El JWT de recuperación se firma con OTRA clave: nunca sirve como token de sesión. */
const RESET_SECRET = JWT_SECRET + ':password-reset';
const GENERIC_FORGOT = { ok: true, message: 'Si la cuenta existe, enviamos un código de 6 dígitos al correo registrado.' };

/** Límite simple por IP en memoria (suficiente para una instancia). */
const ipHits = new Map<string, number[]>();
function ipLimit(ip: string, max = 20, windowMs = 15 * 60_000) {
  const now = Date.now();
  const arr = (ipHits.get(ip) ?? []).filter((t) => now - t < windowMs);
  arr.push(now); ipHits.set(ip, arr);
  if (ipHits.size > 5000) for (const [k, v] of ipHits) if (!v.some((t) => now - t < windowMs)) ipHits.delete(k);
  if (arr.length > max) throw new HttpException('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.', HttpStatus.TOO_MANY_REQUESTS);
}

/** Permisos efectivos = los del rol + los particulares del usuario (conceder / quitar). El Administrador no se ve afectado. */
export const PATIENT_ROLE = 'Paciente';

export function effectivePermissions(u: User): Record<string, string[]> {
  const base: Record<string, string[]> = JSON.parse(JSON.stringify(u.role.permissions ?? {}));
  if (u.role.name === PATIENT_ROLE) return {};
  if (u.role.name === 'Administrador') return Object.fromEntries(Object.keys(MODULES).map((m) => [m, [...ACTIONS]]));   // el administrador siempre tiene todo, incluso módulos nuevos   // el paciente solo usa el portal (/portal), nunca los módulos de gestión
  if (u.role.name === 'Administrador' || !u.permissionOverrides) return base;
  for (const [m, acts] of Object.entries(u.permissionOverrides)) {
    const set = new Set(base[m] ?? []);
    for (const [a, on] of Object.entries(acts ?? {})) on ? set.add(a) : set.delete(a);
    if (set.size) base[m] = [...set]; else delete base[m];
  }
  return base;
}

export function toAuthUser(u: User, physiotherapistId: string | null = null): AuthUser {
  return { physiotherapistId, id: u.id, email: u.email, username: u.username ?? null, fullName: u.fullName, phone: u.phone ?? null, photoAt: u.photoAt ?? null, role: u.role.name, patientId: u.patientId ?? null, permissions: effectivePermissions(u) };
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(@InjectRepository(User) private users: Repository<User>) {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: JWT_SECRET, ignoreExpiration: false });
  }
  /** Se consulta el usuario en cada request: desactivar un usuario o cambiar su rol surte efecto inmediato. */
  async validate(payload: { sub: string; purpose?: string }) {
    if (payload.purpose) throw new UnauthorizedException('Token no válido para sesión');
    const u = await this.users.findOne({ where: { id: payload.sub } });
    if (!u || !u.active) throw new UnauthorizedException('Usuario inactivo o inexistente');
    return toAuthUser(u, (await this.users.manager.getRepository(Physiotherapist).findOne({ where: { userId: u.id }, select: { id: true } }))?.id ?? null);
  }
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(AuditLog) private audit: Repository<AuditLog>,
    @InjectRepository(PasswordReset) private resets: Repository<PasswordReset>,
    @InjectRepository(Company) private companies: Repository<Company>,
    private jwt: JwtService,
    private mailer: MailerService,
  ) {}

  private findByIdentifier(ident: string) {
    return this.users.createQueryBuilder('u').leftJoinAndSelect('u.role', 'r')
      .where('lower(u.email) = lower(:e) OR lower(u.username) = lower(:e)', { e: ident.trim() }).getOne();
  }
  private async companyName() { return (await this.companies.findOne({ where: {} }))?.name || 'SPA'; }

  /** Paso 1: genera y envía el código. Responde igual exista o no la cuenta (no revela usuarios). */
  async forgotPassword(dto: ForgotDto, ip: string) {
    const u = await this.findByIdentifier(dto.identifier);
    if (!u || !u.active || !u.email) {
      await this.audit.insert({ action: 'password_reset_unknown', userEmail: dto.identifier.slice(0, 150), entity: 'auth', ip });
      return GENERIC_FORGOT;
    }
    const since = new Date(Date.now() - 15 * 60_000);
    const recent = await this.resets.find({ where: { userId: u.id, createdAt: MoreThan(since) }, order: { createdAt: 'DESC' } });
    if (recent.length >= RESET_MAX_PER_WINDOW) throw new HttpException('Ya solicitaste varios códigos. Espera unos minutos e inténtalo de nuevo.', HttpStatus.TOO_MANY_REQUESTS);
    if (recent[0] && Date.now() - recent[0].createdAt.getTime() < RESET_COOLDOWN_SECONDS * 1000) {
      const wait = Math.ceil((RESET_COOLDOWN_SECONDS * 1000 - (Date.now() - recent[0].createdAt.getTime())) / 1000);
      throw new HttpException(`Espera ${wait} segundos antes de pedir otro código.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    // Un solo código vigente por usuario
    await this.resets.update({ userId: u.id, usedAt: IsNull() }, { usedAt: new Date() });
    const code = String(randomInt(100000, 1000000));
    await this.resets.insert({ userId: u.id, codeHash: await bcrypt.hash(code, 8), expiresAt: new Date(Date.now() + RESET_CODE_MINUTES * 60_000), attempts: 0 });
    const mail = resetCodeEmail(await this.companyName(), u.fullName, code, RESET_CODE_MINUTES);
    await this.mailer.send(u.email, mail.subject, mail.html, mail.text);
    await this.audit.insert({ action: 'password_reset_requested', userId: u.id, userEmail: u.email, entity: 'auth', ip });
    return GENERIC_FORGOT;
  }

  /** Paso 2: valida el código y entrega un JWT corto exclusivo para cambiar la contraseña. */
  async verifyCode(dto: VerifyCodeDto, ip: string) {
    const bad = () => new BadRequestException('Código inválido o vencido. Solicita uno nuevo.');
    const u = await this.findByIdentifier(dto.identifier);
    if (!u || !u.active) throw bad();
    const r = await this.resets.findOne({ where: { userId: u.id }, order: { createdAt: 'DESC' } });
    if (!r || r.usedAt || r.verifiedAt || r.expiresAt.getTime() < Date.now() || r.attempts >= RESET_MAX_ATTEMPTS) throw bad();
    if (!(await bcrypt.compare(dto.code, r.codeHash))) {
      await this.resets.update(r.id, { attempts: r.attempts + 1 });
      await this.audit.insert({ action: 'password_reset_failed', userId: u.id, userEmail: u.email, entity: 'auth', ip });
      throw new BadRequestException(r.attempts + 1 >= RESET_MAX_ATTEMPTS ? 'Demasiados intentos. Solicita un código nuevo.' : 'Código incorrecto.');
    }
    await this.resets.update(r.id, { verifiedAt: new Date() });
    const resetToken = await this.jwt.signAsync({ sub: u.id, rid: r.id, purpose: 'password-reset' }, { secret: RESET_SECRET, expiresIn: `${RESET_TOKEN_MINUTES}m` });
    return { resetToken, expiresInMinutes: RESET_TOKEN_MINUTES };
  }

  /** Paso 3: con el JWT de recuperación se fija la nueva contraseña (un solo uso). */
  async resetPassword(dto: ResetDto, ip: string) {
    let p: { sub: string; rid: string; purpose: string };
    try { p = await this.jwt.verifyAsync(dto.resetToken, { secret: RESET_SECRET }); }
    catch { throw new BadRequestException('La sesión de recuperación venció. Solicita un código nuevo.'); }
    if (p.purpose !== 'password-reset') throw new BadRequestException('Token inválido.');
    const r = await this.resets.findOne({ where: { id: p.rid, userId: p.sub } });
    if (!r || !r.verifiedAt || r.usedAt) throw new BadRequestException('Este código ya fue usado. Solicita uno nuevo.');
    const u = await this.users.findOne({ where: { id: p.sub } });
    if (!u || !u.active) throw new BadRequestException('Cuenta no disponible.');
    await this.users.update(u.id, { passwordHash: await bcrypt.hash(dto.newPassword, 10) });
    await this.resets.update(r.id, { usedAt: new Date() });
    await this.audit.insert({ action: 'password_reset_done', userId: u.id, userEmail: u.email, entity: 'auth', ip });
    const mail = resetDoneEmail(await this.companyName(), u.fullName);
    void this.mailer.send(u.email, mail.subject, mail.html, mail.text);
    return { ok: true, message: 'Contraseña actualizada. Ya puedes iniciar sesión.' };
  }

  async login(dto: LoginDto, ip: string) {
    const ident = (dto.identifier ?? dto.email ?? '').trim();
    if (!ident) throw new UnauthorizedException('Credenciales inválidas');
    const u = await this.users.createQueryBuilder('u')
      .addSelect('u.passwordHash').leftJoinAndSelect('u.role', 'r')
      .where('lower(u.email) = lower(:e) OR lower(u.username) = lower(:e)', { e: ident }).getOne();
    if (u && u.status === 'blocked' && u.lockedAt) {
      await this.audit.insert({ action: 'login_failed', userId: u.id, userEmail: u.email, entity: 'auth', ip, detail: 'cuenta bloqueada' } as any);
      throw new UnauthorizedException(`Cuenta bloqueada por ${MAX_ATTEMPTS} intentos fallidos. Contacta al administrador para desbloquearla.`);
    }
    const ok = !!u && u.active && (await bcrypt.compare(dto.password, u.passwordHash));
    if (!ok) {
      await this.audit.insert({ action: 'login_failed', userEmail: ident, entity: 'auth', ip });
      if (u && u.active) {
        const n = (u.failedAttempts ?? 0) + 1;
        if (n >= MAX_ATTEMPTS) {
          await this.users.update(u.id, { failedAttempts: n, status: 'blocked', active: false, lockedAt: new Date() });
          await this.audit.insert({ action: 'account_locked', userId: u.id, userEmail: u.email, entity: 'auth', ip });
          throw new UnauthorizedException(`Cuenta bloqueada: ${MAX_ATTEMPTS} intentos fallidos. Contacta al administrador para desbloquearla.`);
        }
        await this.users.update(u.id, { failedAttempts: n });
        const left = MAX_ATTEMPTS - n;
        throw new UnauthorizedException(`Credenciales inválidas. Intento ${n} de ${MAX_ATTEMPTS}${left <= 2 ? ` (te ${left === 1 ? 'queda 1 intento' : 'quedan ' + left + ' intentos'} antes del bloqueo)` : ''}.`);
      }
      throw new UnauthorizedException('Credenciales inválidas');
    }
    await this.users.update(u!.id, { lastLoginAt: new Date(), failedAttempts: 0 });
    await this.audit.insert({ action: 'login', userId: u!.id, userEmail: u!.email, entity: 'auth', ip });
    const accessToken = await this.jwt.signAsync({ sub: u!.id });
    return { accessToken, user: toAuthUser(u!, (await this.users.manager.getRepository(Physiotherapist).findOne({ where: { userId: u!.id }, select: { id: true } }))?.id ?? null) };
  }

  /** El propio usuario edita sus datos de contacto (el correo y el rol solo los cambia el administrador). */
  async updateProfile(user: AuthUser, b: { fullName?: string; phone?: string; username?: string }) {
    const patch: Partial<User> = {};
    if (b.fullName !== undefined) {
      const n = String(b.fullName).trim(); if (n.length < 2 || n.length > 120) throw new BadRequestException('El nombre debe tener entre 2 y 120 caracteres');
      patch.fullName = n;
    }
    if (b.phone !== undefined) patch.phone = String(b.phone).trim().slice(0, 30) || (null as any);
    if (b.username !== undefined) {
      const un = String(b.username ?? '').trim().toLowerCase();
      if (!un) patch.username = null;
      else {
        if (!/^[a-z0-9._-]{3,30}$/.test(un)) throw new BadRequestException('El nombre de usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo');
        const dup = await this.users.findOne({ where: { username: un } });
        if (dup && dup.id !== user.id) throw new BadRequestException('Ese nombre de usuario ya está en uso');
        patch.username = un;
      }
    }
    if (Object.keys(patch).length) await this.users.update(user.id, patch);
    return toAuthUser((await this.users.findOne({ where: { id: user.id } }))!, user.physiotherapistId ?? null);
  }

  async changePassword(user: AuthUser, currentPassword: string, newPassword: string, ip: string) {
    const u = await this.users.createQueryBuilder('u').addSelect('u.passwordHash').where('u.id = :id', { id: user.id }).getOne();
    if (!u || !(await bcrypt.compare(String(currentPassword ?? ''), u.passwordHash))) throw new BadRequestException('La contraseña actual no es correcta');
    const np = String(newPassword ?? '');
    if (np.length < 8) throw new BadRequestException('La nueva contraseña debe tener al menos 8 caracteres');
    if (np.length > 100) throw new BadRequestException('La nueva contraseña es demasiado larga');
    if (np === currentPassword) throw new BadRequestException('La nueva contraseña debe ser distinta de la actual');
    await this.users.update(u.id, { passwordHash: await bcrypt.hash(np, 10) });
    await this.audit.insert({ action: 'password_changed', userId: u.id, userEmail: u.email, entity: 'auth', ip });
    return { ok: true };
  }

  logout(user: AuthUser, ip: string) {
    return this.audit.insert({ action: 'logout', userId: user.id, userEmail: user.email, entity: 'auth', ip });
  }
}

@Controller('auth')
export class AuthController {
  constructor(private svc: AuthService) {}
  @Post('login') login(@Body() dto: LoginDto, @Req() req: any) { return this.svc.login(dto, req.ip); }
  @Post('forgot-password') @HttpCode(200) forgot(@Body() dto: ForgotDto, @Req() req: any) { ipLimit(req.ip); return this.svc.forgotPassword(dto, req.ip); }
  @Post('verify-reset-code') @HttpCode(200) verify(@Body() dto: VerifyCodeDto, @Req() req: any) { ipLimit(req.ip, 30); return this.svc.verifyCode(dto, req.ip); }
  @Post('reset-password') @HttpCode(200) reset(@Body() dto: ResetDto, @Req() req: any) { ipLimit(req.ip, 20); return this.svc.resetPassword(dto, req.ip); }
  @UseGuards(JwtAuthGuard) @Post('logout')
  async logout(@CurrentUser() u: AuthUser, @Req() req: any) { await this.svc.logout(u, req.ip); return { ok: true }; }
  @UseGuards(JwtAuthGuard) @Get('me') me(@CurrentUser() u: AuthUser) { return u; }
  @UseGuards(JwtAuthGuard) @Patch('me') updateMe(@CurrentUser() u: AuthUser, @Body() b: any) { return this.svc.updateProfile(u, b ?? {}); }
  @UseGuards(JwtAuthGuard) @Post('me/password') @HttpCode(200)
  changePassword(@CurrentUser() u: AuthUser, @Body() b: any, @Req() req: any) { ipLimit(req.ip, 15); return this.svc.changePassword(u, b?.currentPassword, b?.newPassword, req.ip); }
}

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([User, AuditLog, PasswordReset, Company]),
    PassportModule,
    JwtModule.register({ secret: JWT_SECRET, signOptions: { expiresIn: process.env.JWT_EXPIRES || '8h' } }),
  ],
  providers: [AuthService, JwtStrategy, MailerService],
  controllers: [AuthController],
  exports: [JwtModule],
})
export class AuthModule {}
