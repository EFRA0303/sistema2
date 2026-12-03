import { Client } from 'pg';
import { COLUMNAS, SECUENCIAS, TABLAS } from './db-names';

/**
 * Migración de nombres a español (idempotente). Se ejecuta ANTES de que TypeORM sincronice el esquema, para que las
 * bases existentes conserven sus datos: renombra tablas, columnas y secuencias en lugar de crear tablas nuevas vacías.
 */
export async function renombrarEsquema(env: NodeJS.ProcessEnv = process.env) {
  const c = new Client({
    host: env.DB_HOST || 'localhost', port: parseInt(env.DB_PORT || '5432'), user: env.DB_USER || 'spa',
    password: env.DB_PASSWORD || 'spa_dev_password', database: env.DB_NAME || 'spa_db',
  });
  for (let i = 0; ; i++) {   // la base puede tardar en estar lista (docker)
    try { await c.connect(); break; } catch (e) { if (i >= 20) throw e; await new Promise((r) => setTimeout(r, 3000)); }
  }
  try {
    const q = (sql: string, p: any[] = []) => c.query(sql, p).then((r) => r.rows);
    const tablas = new Set((await q(`SELECT table_name FROM information_schema.tables WHERE table_schema='public'`)).map((r) => r.table_name));
    await c.query('BEGIN');
    let n = 0;
    for (const [viejo, nuevo] of Object.entries(TABLAS)) {
      if (viejo !== nuevo && tablas.has(viejo) && !tablas.has(nuevo)) { await c.query(`ALTER TABLE "${viejo}" RENAME TO "${nuevo}"`); tablas.delete(viejo); tablas.add(nuevo); n++; }
    }
    const cols = await q(`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`);
    const existe = new Set(cols.map((r) => `${r.table_name}.${r.column_name}`));
    for (const t of Object.values(TABLAS)) {
      for (const [viejo, nuevo] of Object.entries(COLUMNAS)) {
        if (viejo !== nuevo && existe.has(`${t}.${viejo}`) && !existe.has(`${t}.${nuevo}`)) { await c.query(`ALTER TABLE "${t}" RENAME COLUMN "${viejo}" TO "${nuevo}"`); n++; }
      }
    }
    for (const [viejo, nuevo] of Object.entries(SECUENCIAS)) {
      const hay = await q(`SELECT 1 FROM pg_class WHERE relkind='S' AND relname=$1`, [viejo]);
      const ya = await q(`SELECT 1 FROM pg_class WHERE relkind='S' AND relname=$1`, [nuevo]);
      if (hay.length && !ya.length) { await c.query(`ALTER SEQUENCE "${viejo}" RENAME TO "${nuevo}"`); n++; }
    }
    await c.query('COMMIT');
    if (n) console.log(`Esquema migrado a nombres en español: ${n} cambios.`);
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { await c.end(); }
}
