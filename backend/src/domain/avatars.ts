import { BadRequestException, Controller, Delete, Get, NotFoundException, Param, Post, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectDataSource } from '@nestjs/typeorm';
import { existsSync } from 'fs';
import { lookup } from 'dns/promises';
import { isIP } from 'net';
import { DataSource } from 'typeorm';
import { abs, removeFile, saveWebp, slug, stamp } from '../common/storage';
import { Patient, Physiotherapist, Product, Promotion, Treatment, TreatmentPackage, User } from '../entities';
import { Body } from '@nestjs/common';
import { AuthUser, CurrentUser, Perm } from '../common/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../common/guards';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Kind = 'patients' | 'physiotherapists' | 'users' | 'products' | 'packages' | 'promotions' | 'treatments';
const COVER = (k: Kind) => k === 'packages' || k === 'promotions' || k === 'treatments';
const entityOf = (kind: Kind) => (kind === 'treatments' ? Treatment : kind === 'promotions' ? Promotion : kind === 'packages' ? TreatmentPackage : kind === 'patients' ? Patient : kind === 'users' ? User : kind === 'products' ? Product : Physiotherapist);
const DIR: Record<Kind, string> = { patients: 'perfiles/pacientes', physiotherapists: 'perfiles/fisioterapeutas', users: 'perfiles/usuarios', products: 'productos', packages: 'paquetes', promotions: 'promociones', treatments: 'tratamientos' };


/** ¿La dirección es interna/privada? (protección contra SSRF) */
function privateIp(ip: string): boolean {
  if (isIP(ip) === 4) { const [a, b] = ip.split('.').map(Number); return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224; }
  const x = ip.toLowerCase(); if (x.startsWith('::ffff:')) return privateIp(x.slice(7));
  return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80');
}
async function safeUrl(raw: string): Promise<URL> {
  let u: URL; try { u = new URL(raw); } catch { throw new BadRequestException('El enlace no es válido'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new BadRequestException('El enlace debe empezar con http:// o https://');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  let ips: string[]; try { ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address); } catch { throw new BadRequestException('No se pudo encontrar el sitio del enlace'); }
  if (!ips.length || ips.some(privateIp)) throw new BadRequestException('Ese enlace no está permitido');
  return u;
}

/**
 * Foto de perfil de pacientes y fisioterapeutas: se recorta a cuadrado (512 px), se convierte a WEBP y se guarda en
 * uploads/perfiles/<pacientes|fisioterapeutas>/ con nombre ordenado:  <CÓDIGO|nombre>_<AAAAMMDD-HHMMSS>.webp
 */
@Controller('avatars')
export class AvatarsController {
  constructor(@InjectDataSource() private ds: DataSource) {}

  private async put(kind: Kind, id: string, file?: Express.Multer.File) {
    if (!UUID.test(id)) throw new NotFoundException();
    if (!file?.buffer?.length) throw new BadRequestException('Selecciona una imagen');
    const repo = this.ds.getRepository(entityOf(kind) as any);
    const row: any = await repo.findOne({ where: { id } as any });
    if (!row) throw new NotFoundException('Registro no encontrado');
    const label = COVER(kind) ? slug(row.code || row.name).toUpperCase() : kind === 'patients' ? slug(row.code || `${row.firstName}-${row.lastName}`).toUpperCase() : slug(row.fullName ?? row.name);
    let saved: { rel: string };
    try { saved = await saveWebp(file.buffer, { dir: DIR[kind], name: `${label}_${stamp()}`, ...(COVER(kind) ? { cover: [960, 540] as [number, number] } : { square: 512 }), quality: 82 }); }
    catch { throw new BadRequestException('El archivo no es una imagen válida (usa JPG, PNG o WEBP)'); }
    removeFile(row.photoFile);                       // reemplaza: no quedan fotos huérfanas
    const photoAt = new Date(); await repo.update(id, { photoAt, photoFile: saved.rel } as any);
    return { photoAt };
  }
  private async drop(kind: Kind, id: string) {
    if (!UUID.test(id)) throw new NotFoundException();
    const repo = this.ds.getRepository(entityOf(kind) as any);
    const row: any = await repo.findOne({ where: { id } as any });
    if (row) { removeFile(row.photoFile); await repo.update(id, { photoAt: null, photoFile: null } as any); }
    return { photoAt: null };
  }

  /** Un fisioterapeuta cambia SU propia foto (no necesita permiso de administración). */
  private async mine(u: AuthUser) {
    const ph = await this.ds.getRepository(Physiotherapist).findOne({ where: { userId: u.id } });
    if (!ph) throw new NotFoundException('Tu usuario no está vinculado a un fisioterapeuta');
    return ph.id;
  }
  @UseGuards(JwtAuthGuard) @Post('my/physiotherapist')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 9 * 1024 * 1024 } }))
  async myPhoto(@CurrentUser() u: AuthUser, @UploadedFile() f: Express.Multer.File) { return this.put('physiotherapists', await this.mine(u), f); }
  @UseGuards(JwtAuthGuard) @Delete('my/physiotherapist')
  async myPhotoDrop(@CurrentUser() u: AuthUser) { return this.drop('physiotherapists', await this.mine(u)); }

  /** Cualquier usuario cambia SU propia foto de perfil. */
  @UseGuards(JwtAuthGuard) @Post('my/user')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 9 * 1024 * 1024 } }))
  myUserPhoto(@CurrentUser() u: AuthUser, @UploadedFile() f: Express.Multer.File) { return this.put('users', u.id, f); }
  @UseGuards(JwtAuthGuard) @Delete('my/user')
  myUserPhotoDrop(@CurrentUser() u: AuthUser) { return this.drop('users', u.id); }

  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('physiotherapists/:id') @Perm('physiotherapists', 'edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 9 * 1024 * 1024 } }))
  physio(@Param('id') id: string, @UploadedFile() f: Express.Multer.File) { return this.put('physiotherapists', id, f); }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('patients/:id') @Perm('patients', 'edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 9 * 1024 * 1024 } }))
  patient(@Param('id') id: string, @UploadedFile() f: Express.Multer.File) { return this.put('patients', id, f); }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('users/:id') @Perm('users', 'edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 9 * 1024 * 1024 } }))
  user(@Param('id') id: string, @UploadedFile() f: Express.Multer.File) { return this.put('users', id, f); }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('users/:id') @Perm('users', 'edit')
  dropUser(@Param('id') id: string) { return this.drop('users', id); }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('products/:id') @Perm('inventory', 'edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 9 * 1024 * 1024 } }))
  product(@Param('id') id: string, @UploadedFile() f: Express.Multer.File) { return this.put('products', id, f); }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('products/:id') @Perm('inventory', 'edit')
  dropProduct(@Param('id') id: string) { return this.drop('products', id); }
  /** Portada del paquete (16:9) */
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('packages/:id') @Perm('catalog', 'edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 9 * 1024 * 1024 } }))
  pkg(@Param('id') id: string, @UploadedFile() f: Express.Multer.File) { return this.put('packages', id, f); }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('packages/:id') @Perm('catalog', 'edit')
  dropPkg(@Param('id') id: string) { return this.drop('packages', id); }
  /** Descarga (solo vista previa) una imagen desde un enlace público; el cliente luego la sube con «Usar imagen». */
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('fetch-url') @Perm('catalog', 'edit')
  async fetchUrl(@Body() b: { url?: string }, @Res() res: any) {
    let u = await safeUrl(String(b?.url ?? '').trim());
    const MAX = 9 * 1024 * 1024; let r: Response | undefined;
    for (let i = 0; i < 4; i++) {
      try { r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'Mozilla/5.0 SPA-Importador', Accept: 'image/*' } }); }
      catch { throw new BadRequestException('No se pudo descargar la imagen del enlace'); }
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = await safeUrl(new URL(r.headers.get('location')!, u).toString()); continue; }
      break;
    }
    if (!r || !r.ok) throw new BadRequestException(`El sitio respondió con error${r ? ` (${r.status})` : ''}. Prueba subiendo el archivo.`);
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/')) throw new BadRequestException('El enlace no es una imagen directa. Pega la dirección de la imagen, no la de la publicación.');
    if (Number(r.headers.get('content-length') || 0) > MAX) throw new BadRequestException('La imagen pesa más de 9 MB');
    const chunks: Buffer[] = []; let n = 0;
    try { for await (const c of r.body as any) { n += c.length; if (n > MAX) throw new BadRequestException('La imagen pesa más de 9 MB'); chunks.push(Buffer.from(c)); } }
    catch (e) { if (e instanceof BadRequestException) throw e; throw new BadRequestException('Se interrumpió la descarga de la imagen'); }
    res.set({ 'Content-Type': type, 'Cache-Control': 'no-store' }); res.send(Buffer.concat(chunks));
  }

  /** Imagen del tratamiento (16:9) */
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('treatments/:id') @Perm('catalog', 'edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 9 * 1024 * 1024 } }))
  treatment(@Param('id') id: string, @UploadedFile() f: Express.Multer.File) { return this.put('treatments', id, f); }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('treatments/:id') @Perm('catalog', 'edit')
  dropTreatment(@Param('id') id: string) { return this.drop('treatments', id); }
  /** Imagen de la promoción (16:9) */
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Post('promotions/:id') @Perm('catalog', 'edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 9 * 1024 * 1024 } }))
  promo(@Param('id') id: string, @UploadedFile() f: Express.Multer.File) { return this.put('promotions', id, f); }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('promotions/:id') @Perm('catalog', 'edit')
  dropPromo(@Param('id') id: string) { return this.drop('promotions', id); }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('physiotherapists/:id') @Perm('physiotherapists', 'edit')
  dropPhysio(@Param('id') id: string) { return this.drop('physiotherapists', id); }
  @UseGuards(JwtAuthGuard, PermissionsGuard) @Delete('patients/:id') @Perm('patients', 'edit')
  dropPatient(@Param('id') id: string) { return this.drop('patients', id); }

  /** Se sirve por URL con el id (UUID no adivinable) para poder usarla en <img>; el parámetro ?v= invalida la caché al cambiarla. */
  @Get(':kind/:id')
  async show(@Param('kind') kind: string, @Param('id') id: string, @Res() res: any) {
    if ((kind !== 'patients' && kind !== 'physiotherapists' && kind !== 'users' && kind !== 'products' && kind !== 'packages' && kind !== 'promotions' && kind !== 'treatments') || !UUID.test(id)) throw new NotFoundException();
    const row: any = await this.ds.getRepository(entityOf(kind) as any).findOne({ where: { id } as any });
    if (!row?.photoFile) throw new NotFoundException('Sin foto');
    const p = abs(row.photoFile);
    if (!existsSync(p)) throw new NotFoundException('Sin foto');
    res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    res.sendFile(p);
  }
}
