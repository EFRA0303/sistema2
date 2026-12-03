import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { existsSync, rmdirSync, statSync } from 'fs';
import { extname, join } from 'path';
import { DataSource } from 'typeorm';
import { Company, Patient, PatientFile } from '../entities';
import { UPLOAD_ROOT, abs, ensureStructure, freeName, moveFile, slug, stamp } from '../common/storage';

const COMPANY_LEGACY = [
  { file: 'logo.webp', label: 'logo', col: 'logoFile', flag: 'hasLogo' },
  { file: 'login-bg.webp', label: 'fondo-login', col: 'loginBgFile', flag: 'hasLoginBg' },
  { file: 'panel-bg.webp', label: 'fondo-panel', col: 'panelBgFile', flag: 'hasPanelBg' },
] as const;
const STAGE_ES: Record<string, string> = { before: 'antes', during: 'durante', after: 'despues' };

/** Crea la estructura de carpetas de uploads/ y ordena (una sola vez) los archivos de versiones anteriores. */
@Injectable()
export class StorageMigration implements OnModuleInit {
  private log = new Logger('Uploads');
  constructor(@InjectDataSource() private ds: DataSource) {}

  async onModuleInit() {
    try { ensureStructure(); await this.company(); await this.patientFiles(); }
    catch (e: any) { this.log.warn(`No se pudo ordenar uploads/: ${e.message}`); }
  }

  private async company() {
    const c = (await this.ds.getRepository(Company).find({ take: 1 }))[0]; if (!c) return;
    for (const k of COMPANY_LEGACY) {
      const old = join(UPLOAD_ROOT, 'company', k.file);
      if ((c as any)[k.col] || !existsSync(old)) continue;
      const rel = `empresa/${freeName('empresa', `${k.label}_${stamp(statSync(old).mtime)}`, 'webp')}`;
      moveFile(old, rel); await this.ds.getRepository(Company).update(c.id, { [k.col]: rel, [k.flag]: true } as any);
      this.log.log(`Archivo de empresa ordenado: ${rel}`);
    }
    try { rmdirSync(join(UPLOAD_ROOT, 'company')); } catch { /* no vacía o inexistente */ }
  }

  private async patientFiles() {
    const repo = this.ds.getRepository(PatientFile);
    const rows = await repo.createQueryBuilder('f').where("f.storedName NOT LIKE '%/%'").getMany(); let n = 0;
    for (const f of rows) {
      const from = join(UPLOAD_ROOT, f.storedName); if (!existsSync(from)) continue;
      const pt = await this.ds.getRepository(Patient).findOne({ where: { id: f.patientId }, withDeleted: true }); if (!pt) continue;
      const dir = `pacientes/${slug(pt.code, 30).toUpperCase()}/${f.kind === 'photo' ? 'fotos' : 'documentos'}`;
      const ext = (extname(f.storedName).replace('.', '') || 'bin').toLowerCase();
      const base = f.kind === 'photo'
        ? ['foto', STAGE_ES[f.stage ?? ''] ?? (f.stage ? slug(f.stage) : null), f.bodyArea ? slug(f.bodyArea, 24) : null, stamp(f.createdAt)].filter(Boolean).join('_')
        : ['documento', slug(f.title || f.originalName, 40), stamp(f.createdAt)].join('_');
      const rel = `${dir}/${freeName(dir, base, ext)}`;
      moveFile(abs(f.storedName), rel); await repo.update(f.id, { storedName: rel } as any); n++;
    }
    if (n) this.log.log(`${n} archivo(s) de pacientes ordenados en uploads/pacientes/`);
  }
}
