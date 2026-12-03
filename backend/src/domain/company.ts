import {
  BadRequestException, Body, Controller, Delete, Get, Injectable, NotFoundException, Param, Post, Put, Res,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectRepository } from '@nestjs/typeorm';
import { existsSync, unlinkSync } from 'fs';
import { join } from 'path';
import { Repository } from 'typeorm';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { UPLOAD_ROOT as ROOT_DIR, abs, removeFile, saveWebp, stamp } from '../common/storage';
import { Company } from '../entities';
import { Perm } from '../common/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../common/guards';

/** Carpeta antigua (nombres fijos). Las instalaciones previas se migran al arrancar. */
const LEGACY_DIR = join(ROOT_DIR, 'company');

/** kind (URL) -> archivo, campo booleano, límite de tamaño y dimensión máxima */
const KINDS = {
  logo: { file: 'logo.webp', label: 'logo', col: 'logoFile', flag: 'hasLogo', maxMb: 5, maxSide: 600 },
  'login-bg': { file: 'login-bg.webp', label: 'fondo-login', col: 'loginBgFile', flag: 'hasLoginBg', maxMb: 8, maxSide: 1920 },
  'panel-bg': { file: 'panel-bg.webp', label: 'fondo-panel', col: 'panelBgFile', flag: 'hasPanelBg', maxMb: 8, maxSide: 1920 },
} as const;
type Kind = keyof typeof KINDS;
/** Ruta absoluta de la imagen vigente (nombre ordenado en uploads/empresa/ o, si aún no se migró, el archivo antiguo). */
/** Borra la imagen vigente (nombre ordenado o archivo antiguo). */
const dropOld = (c: Company, k: Kind) => { const f = (c as any)[KINDS[k].col] as string | null; if (f) removeFile(f); else { try { unlinkSync(join(LEGACY_DIR, KINDS[k].file)); } catch { /* sin archivo antiguo */ } } };
const pathOf = (k: Kind, c: Company) => { const f = (c as any)[KINDS[k].col] as string | null; return f ? abs(f) : join(LEGACY_DIR, KINDS[k].file); };
const kindOf = (k: string): Kind => {
  if (!(k in KINDS)) throw new NotFoundException('Recurso no encontrado');
  return k as Kind;
};

export class UpdateCompanyDto {
  @IsOptional() @IsString() @MaxLength(150) name?: string;
  @IsOptional() @IsString() @MaxLength(150) legalName?: string;
  @IsOptional() @IsString() @MaxLength(30) taxId?: string;
  @IsOptional() @IsString() @MaxLength(180) activity?: string;
  @IsOptional() @IsString() @MaxLength(30) phone1?: string;
  @IsOptional() @IsString() @MaxLength(30) phone2?: string;
  @IsOptional() @IsString() @MaxLength(150) email?: string;
  @IsOptional() @IsString() @MaxLength(255) address?: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  @IsOptional() @IsString() @MaxLength(3) currency?: string;
  @IsOptional() @IsString() @MaxLength(40) subtitle?: string;
  @IsOptional() @IsString() @MaxLength(60) loginEyebrow?: string;
  @IsOptional() @IsString() @MaxLength(180) tagline?: string;
  @IsOptional() @IsString() @MaxLength(80) loginTitle?: string;
  @IsOptional() @IsString() @MaxLength(320) shortDescription?: string;
  @IsOptional() @IsString() @MaxLength(30) whatsapp?: string;
  @IsOptional() @IsString() @Matches(/^(\d{1,4})?$/, { message: 'El prefijo de país debe tener solo números (ej. 591)' }) countryCode?: string;
  @IsOptional() @IsString() @MaxLength(1000) whatsappTemplate?: string;
  @IsOptional() @IsString() @MaxLength(1500) reminderTemplate?: string;
  @IsOptional() @IsString() @MaxLength(1500) confirmTemplate?: string;
}

@Injectable()
export class CompanyService {
  constructor(@InjectRepository(Company) private repo: Repository<Company>) {}

  async get(): Promise<Company> {
    const c = await this.repo.find({ order: { createdAt: 'ASC' }, take: 1 });
    if (c[0]) return c[0];
    return this.repo.save(this.repo.create({}));
  }

  publicIdentity(c: Company) {
    return {
      name: c.name, subtitle: c.subtitle, loginEyebrow: c.loginEyebrow, tagline: c.tagline,
      loginTitle: c.loginTitle, shortDescription: c.shortDescription, currency: c.currency || 'BOB',
      hasLogo: c.hasLogo, hasLoginBg: c.hasLoginBg, hasPanelBg: c.hasPanelBg, assetsVersion: c.assetsVersion,
    };
  }

  async update(dto: UpdateCompanyDto) {
    const c = await this.get();
    const patch: Record<string, any> = {};
    for (const [k, v] of Object.entries(dto)) patch[k] = typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v;
    // campos obligatorios con valor por defecto: no pueden quedar vacíos
    const defaults: Record<string, string> = {
      name: 'SPA', subtitle: 'Gestión integral', loginEyebrow: 'Tu bienestar, nuestra pasión',
      tagline: 'Cuidar de cada paciente,\ncomienza con una mejor organización.', loginTitle: 'Ingresa a tu espacio', currency: 'BOB', countryCode: '591',
    };
    for (const [k, d] of Object.entries(defaults)) if (k in patch && patch[k] == null) patch[k] = d;
    if (patch.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.email)) throw new BadRequestException('El correo de la empresa no es válido');
    if (patch.currency) {
      // Código ISO 4217 (BOB, USD, EUR, PEN, CLP, ARS…). Los montos se guardan como números; la moneda solo define el símbolo y el formato.
      patch.currency = String(patch.currency).toUpperCase();
      const valid: string[] = (Intl as any).supportedValuesOf ? (Intl as any).supportedValuesOf('currency') : [];
      if (!/^[A-Z]{3}$/.test(patch.currency) || (valid.length && !valid.includes(patch.currency))) throw new BadRequestException('Moneda no válida. Use un código ISO 4217, por ejemplo BOB, USD, EUR, PEN.');
    }
    await this.repo.update(c.id, patch);
    return this.get();
  }

  async saveImage(kind: Kind, file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Seleccione una imagen');
    const spec = KINDS[kind];
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) throw new BadRequestException('Solo se permiten imágenes JPG, PNG o WEBP');
    if (file.size > spec.maxMb * 1024 * 1024) throw new BadRequestException(`La imagen supera el máximo de ${spec.maxMb} MB`);
    // Se convierte a WEBP en el servidor y se guarda en uploads/empresa/ como <tipo>_<AAAAMMDD-HHMMSS>.webp
    let saved: { rel: string };
    try { saved = await saveWebp(file.buffer, { dir: 'empresa', name: `${spec.label}_${stamp()}`, maxSide: spec.maxSide, quality: kind === 'logo' ? 90 : 78 }); }
    catch { throw new BadRequestException('El archivo no es una imagen válida'); }
    const c = await this.get();
    dropOld(c, kind);
    await this.repo.update(c.id, { [spec.flag]: true, [spec.col]: saved.rel, assetsVersion: c.assetsVersion + 1 } as any);
    return this.get();
  }

  async removeImage(kind: Kind) {
    const c = await this.get();
    dropOld(c, kind);
    await this.repo.update(c.id, { [KINDS[kind].flag]: false, [KINDS[kind].col]: null, assetsVersion: c.assetsVersion + 1 } as any);
    return this.get();
  }
}

@Controller('company')
export class CompanyController {
  constructor(private svc: CompanyService) {}

  /** Público: lo necesita la pantalla de login (aún sin sesión). Solo textos y banderas, nada sensible. */
  @Get('public')
  async pub() { return this.svc.publicIdentity(await this.svc.get()); }

  /** Público: imágenes ya convertidas a WEBP (logo, portada y fondo del login). */
  @Get('asset/:kind')
  async asset(@Param('kind') k: string, @Res() res: any) {
    const kind = kindOf(k);
    const p = pathOf(kind, await this.svc.get());
    if (!existsSync(p)) throw new NotFoundException('Sin imagen');
    res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    res.sendFile(p);
  }

  /** Para cualquier usuario con sesión: lo usa el botón de WhatsApp de Pacientes (no expone datos fiscales). */
  @UseGuards(JwtAuthGuard) @Get('whatsapp')
  async whatsapp() {
    const c = await this.svc.get();
    return { name: c.name, whatsapp: c.whatsapp, countryCode: c.countryCode || '591', template: c.whatsappTemplate, reminderTemplate: c.reminderTemplate, confirmTemplate: c.confirmTemplate };
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard) @Get() @Perm('company', 'view')
  get() { return this.svc.get(); }

  @UseGuards(JwtAuthGuard, PermissionsGuard) @Put() @Perm('company', 'edit')
  update(@Body() dto: UpdateCompanyDto) { return this.svc.update(dto); }

  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('upload/:kind') @Perm('company', 'edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 9 * 1024 * 1024 } }))
  upload(@Param('kind') k: string, @UploadedFile() file: Express.Multer.File) { return this.svc.saveImage(kindOf(k), file); }

  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('asset/:kind') @Perm('company', 'edit')
  remove(@Param('kind') k: string) { return this.svc.removeImage(kindOf(k)); }
}
