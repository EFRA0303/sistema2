import { existsSync, mkdirSync, renameSync, unlinkSync, writeFileSync } from 'fs';
import { dirname, join, resolve, sep } from 'path';
import sharp from 'sharp';

/**
 * Almacenamiento ordenado de archivos subidos. Todo vive bajo `uploads/`, una carpeta por área:
 *
 *   uploads/empresa/                       logo, fondo del login, fondo del panel
 *   uploads/perfiles/pacientes/            fotos de perfil de pacientes
 *   uploads/perfiles/fisioterapeutas/      fotos de perfil de fisioterapeutas
 *   uploads/pacientes/<CÓDIGO>/fotos/      fotos clínicas (antes / durante / después)
 *   uploads/pacientes/<CÓDIGO>/documentos/ consentimientos, informes, PDF
 *   uploads/productos/                     imágenes de productos
 *
 * Los nombres siguen el patrón  <tipo>_<detalle>_<AAAAMMDD-HHMMSS>.<ext>  (hora de Bolivia).
 * En la base de datos solo se guarda la ruta RELATIVA a `uploads/` (nunca una ruta absoluta).
 */
export const UPLOAD_ROOT = process.env.UPLOAD_DIR || join(process.cwd(), 'uploads');
export const AREAS = ['empresa', 'perfiles/pacientes', 'perfiles/fisioterapeutas', 'perfiles/usuarios', 'pacientes', 'productos'];

export function ensureStructure() { for (const a of AREAS) mkdirSync(join(UPLOAD_ROOT, a), { recursive: true }); }

/** Ruta absoluta de una ruta relativa, garantizando que no salga de `uploads/`. */
export function abs(rel: string) {
  const p = resolve(UPLOAD_ROOT, rel); const root = resolve(UPLOAD_ROOT);
  if (p !== root && !p.startsWith(root + sep)) throw new Error('Ruta de archivo no permitida');
  return p;
}

export const slug = (s: string, max = 40) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max) || 'archivo';

/** AAAAMMDD-HHMMSS en hora de Bolivia */
export function stamp(d = new Date()) {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(d);
  return f.replace(/[-:]/g, '').replace(' ', '-');
}

/** Nombre libre de colisiones dentro de la carpeta (agrega -2, -3… si ya existe). */
export function freeName(dir: string, base: string, ext: string) {
  let n = base, i = 2;
  while (existsSync(join(UPLOAD_ROOT, dir, `${n}.${ext}`))) n = `${base}-${i++}`;
  return `${n}.${ext}`;
}

/** Convierte cualquier imagen a WEBP y la guarda con nombre ordenado. Devuelve la ruta relativa. */
export async function saveWebp(buffer: Buffer, o: { dir: string; name: string; maxSide?: number; square?: number; cover?: [number, number]; quality?: number }) {
  let out: Buffer;
  try {
    let img = sharp(buffer).rotate();
    img = o.cover ? img.resize(o.cover[0], o.cover[1], { fit: 'cover', position: 'attention' }) : o.square ? img.resize(o.square, o.square, { fit: 'cover', position: 'attention' }) : img.resize({ width: o.maxSide ?? 2400, height: o.maxSide ?? 2400, fit: 'inside', withoutEnlargement: true });
    out = await img.webp({ quality: o.quality ?? 82 }).toBuffer();
  } catch { throw new Error('INVALID_IMAGE'); }
  mkdirSync(join(UPLOAD_ROOT, o.dir), { recursive: true });
  const rel = `${o.dir}/${freeName(o.dir, o.name, 'webp')}`;
  writeFileSync(abs(rel), out);
  return { rel, size: out.length };
}

/** Guarda un archivo que no es imagen (PDF…) con nombre ordenado. */
export function saveRaw(buffer: Buffer, o: { dir: string; name: string; ext: string }) {
  mkdirSync(join(UPLOAD_ROOT, o.dir), { recursive: true });
  const rel = `${o.dir}/${freeName(o.dir, o.name, o.ext)}`;
  writeFileSync(abs(rel), buffer);
  return { rel, size: buffer.length };
}

export function removeFile(rel?: string | null) { try { if (rel) { const p = abs(rel); if (existsSync(p)) unlinkSync(p); } } catch { /* ya no existe */ } }

/** Mueve un archivo existente a una ruta relativa nueva (migración de archivos antiguos). */
export function moveFile(fromAbs: string, toRel: string) {
  const to = abs(toRel); mkdirSync(dirname(to), { recursive: true }); renameSync(fromAbs, to);
}
