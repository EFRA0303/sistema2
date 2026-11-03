import { Controller, Get, Injectable, Module, Post, Body, Req, UnauthorizedException, UseGuards, Global } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule, PassportStrategy } from '@nestjs/passport';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { IsEmail, IsString, MinLength } from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { AuditLog, User } from '../entities';
import { AuthUser, CurrentUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/guards';

export const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

class LoginDto {
  @IsEmail() email: string;
  @IsString() @MinLength(1) password: string;
}

export function toAuthUser(u: User): AuthUser {
  return { id: u.id, email: u.email, fullName: u.fullName, role: u.role.name, permissions: u.role.permissions };
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(@InjectRepository(User) private users: Repository<User>) {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: JWT_SECRET, ignoreExpiration: false });
  }
  /** Se consulta el usuario en cada request: desactivar un usuario o cambiar su rol surte efecto inmediato. */
  async validate(payload: { sub: string }) {
    const u = await this.users.findOne({ where: { id: payload.sub } });
    if (!u || !u.active) throw new UnauthorizedException('Usuario inactivo o inexistente');
    return toAuthUser(u);
  }
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(AuditLog) private audit: Repository<AuditLog>,
    private jwt: JwtService,
  ) {}

  async login(dto: LoginDto, ip: string) {
    const u = await this.users.createQueryBuilder('u')
      .addSelect('u.passwordHash').leftJoinAndSelect('u.role', 'r')
      .where('lower(u.email) = lower(:e)', { e: dto.email }).getOne();
    const ok = !!u && u.active && (await bcrypt.compare(dto.password, u.passwordHash));
    if (!ok) {
      await this.audit.insert({ action: 'login_failed', userEmail: dto.email, entity: 'auth', ip });
      throw new UnauthorizedException('Credenciales inválidas');
    }
    await this.users.update(u!.id, { lastLoginAt: new Date() });
    await this.audit.insert({ action: 'login', userId: u!.id, userEmail: u!.email, entity: 'auth', ip });
    const accessToken = await this.jwt.signAsync({ sub: u!.id });
    return { accessToken, user: toAuthUser(u!) };
  }

  logout(user: AuthUser, ip: string) {
    return this.audit.insert({ action: 'logout', userId: user.id, userEmail: user.email, entity: 'auth', ip });
  }
}

@Controller('auth')
export class AuthController {
  constructor(private svc: AuthService) {}
  @Post('login') login(@Body() dto: LoginDto, @Req() req: any) { return this.svc.login(dto, req.ip); }
  @UseGuards(JwtAuthGuard) @Post('logout')
  async logout(@CurrentUser() u: AuthUser, @Req() req: any) { await this.svc.logout(u, req.ip); return { ok: true }; }
  @UseGuards(JwtAuthGuard) @Get('me') me(@CurrentUser() u: AuthUser) { return u; }
}

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([User, AuditLog]),
    PassportModule,
    JwtModule.register({ secret: JWT_SECRET, signOptions: { expiresIn: process.env.JWT_EXPIRES || '8h' } }),
  ],
  providers: [AuthService, JwtStrategy],
  controllers: [AuthController],
  exports: [JwtModule],
})
export class AuthModule {}
