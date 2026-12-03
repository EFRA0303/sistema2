import { toE164 } from '../common/phone';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import {
  Appointment, Assessment, BodyMeasurement, EmergencyContact, InformedConsent, MedicalRecord, Patient, PatientTreatment,
  Physiotherapist, StaffSchedule, BusinessHours, Product, Promotion, Role, Session, Treatment, TreatmentPackage, User, Company,
} from '../entities';
import { MODULES } from '../common/permissions';
import { InventoryService, SalesService, SEQUENCES_SQL } from './services';

/** Credenciales de PRUEBA. Cambiar/eliminar antes de usar en producción (SEED_ON_START=false). */
export const TEST_USERS: { email: string; username: string; password: string; fullName: string; role: string; overrides?: Record<string, Record<string, boolean>> }[] = [
  { email: 'admin@spa.test', username: 'admin', password: 'Admin123*', fullName: 'Administrador del Sistema', role: 'Administrador' },
  // Dos recepcionistas con el mismo rol y permisos particulares distintos (ejemplo): Rosa además ve productos; Rita solo gestiona reservas.
  { email: 'recepcion@spa.test', username: 'recepcion', password: 'Recepcion123*', fullName: 'Rosa Recepción', role: 'Recepcionista', overrides: { inventory: { view: true } } },
  { email: 'recepcion2@spa.test', username: 'recepcion2', password: 'Recepcion123*', fullName: 'Rita Secretaria', role: 'Recepcionista', overrides: { sales: { view: false, create: false, edit: false }, 'patient-treatments': { create: false, edit: false } } },
  { email: 'fisio1@spa.test', username: 'fisio1', password: 'Fisio123*', fullName: 'Lic. Carla Mendoza', role: 'Fisioterapeuta' },
  { email: 'fisio2@spa.test', username: 'fisio2', password: 'Fisio123*', fullName: 'Lic. Andrés Rojas', role: 'Fisioterapeuta' },
];

const ALL5 = ['view', 'create', 'edit', 'delete', 'authorize'];
const P = (spec: Record<string, string>) => {
  const map: Record<string, string> = { v: 'view', c: 'create', e: 'edit', d: 'delete', a: 'authorize' };
  return Object.fromEntries(Object.entries(spec).map(([m, s]) => [m, [...s].map((x) => map[x])]));
};
const everything = Object.fromEntries(Object.keys(MODULES).map((m) => [m, [...ALL5]]));

export const ROLE_DEFS: { name: string; description: string; permissions: Record<string, string[]> }[] = [
  { name: 'Administrador', description: 'Acceso total', permissions: everything },
  { name: 'Recepcionista', description: 'Pacientes, citas y cobros', permissions: P({
      dashboard: 'v', patients: 'vce', files: 'vc', consents: 'vce', assessments: 'v', measurements: 'v', 'patient-treatments': 'vce',
      sessions: 'v', appointments: 'vce', absences: 'vcd', catalog: 'v', physiotherapists: 'v', sales: 'vce' }) },
  { name: 'Fisioterapeuta', description: 'Atención clínica del paciente', permissions: P({
      dashboard: 'v', patients: 've', files: 'vce', consents: 'vce', assessments: 'vce', measurements: 'vce', 'patient-treatments': 've',
      sessions: 'vce', appointments: 'vce', absences: '', catalog: 'v', physiotherapists: 'v', inventory: 'v' }) },
  { name: 'Paciente', description: 'Acceso limitado: solo el portal del paciente (reservar y ver sus citas)', permissions: {} },
];

const dstr = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };
const at = (offset: number, h: number, min = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(h, min, 0, 0); return d; };

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  constructor(private ds: DataSource, private inv: InventoryService, private sales: SalesService) {}

  async onApplicationBootstrap() {
    for (const sql of SEQUENCES_SQL) await this.ds.query(sql);
    await this.ensureCompany();
    await this.ensureCodes();
    await this.ensureUsernames();
    await this.ensurePhones();
    if (process.env.SEED_ON_START === 'false') return;
    if ((await this.ds.getRepository(Role).count()) > 0) { await this.ensurePatientRole(); await this.ensureAbsenceRoles(); await this.ensureCodes(); return; }
    console.log('Base de datos vacía: cargando datos de prueba…');
    await this.ds.transaction((m) => this.seed(m));
    await this.ensurePhones();
    await this.ensureCodes();
    console.log('Datos de prueba cargados.');
  }

  /**
   * Recibos de pago: cada pago anterior queda dentro de un recibo. El primer pago de cada compra conserva el RP de la compra
   * (RP-000012) y los siguientes reciben RP nuevos, en orden de fecha, a continuación de la misma secuencia. Idempotente.
   */
  private async ensureReceipts() {
    const q = (sql: string, a?: any[]) => this.ds.query(sql, a);
    const rows: any[] = await q(`SELECT p.id, p.nota_venta_id nid, n.numero num, n.paciente_id pid, p.pagado_el at, p.recibido_por_id by
      FROM pagos p JOIN notas_venta n ON n.id = p.nota_venta_id WHERE p.recibo_id IS NULL ORDER BY p.nota_venta_id, p.pagado_el, p."createdAt", p.id`);
    if (!rows.length) return;
    // la secuencia debe quedar por encima de todos los RP ya usados
    await q(`SELECT setval('secuencia_nota_venta', m) FROM (SELECT GREATEST(COALESCE((SELECT max(substr(numero, 4)::bigint) FROM notas_venta WHERE numero ~ '^RP-[0-9]+$'), 0),
      COALESCE((SELECT max(substr(numero, 4)::bigint) FROM recibos WHERE numero ~ '^RP-[0-9]+$'), 0)) m) x WHERE m > 0 AND m > (SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM secuencia_nota_venta)`);
    const put = async (r: any, number: string) => {
      const [rc] = await q(`INSERT INTO recibos (numero, paciente_id, pagado_el, total, recibido_por_id) VALUES ($1, $2, $3, 0, $4) RETURNING id`, [number, r.pid, r.at, r.by]);
      await q(`UPDATE pagos SET recibo_id = $1, numero_recibo = $2 WHERE id = $3`, [rc.id, Number(number.slice(3)), r.id]);
    };
    const seen = new Set<string>(); const rest: any[] = [];
    for (const r of rows) {
      if (!seen.has(r.nid) && /^RP-\d+$/.test(r.num) && !(await q(`SELECT 1 FROM recibos WHERE numero = $1`, [r.num])).length) { seen.add(r.nid); await put(r, r.num); }
      else { seen.add(r.nid); rest.push(r); }
    }
    rest.sort((a, b) => +new Date(a.at) - +new Date(b.at));
    for (const r of rest) { const [{ n }] = await q(`SELECT nextval('secuencia_nota_venta') n`); await put(r, 'RP-' + String(n).padStart(6, '0')); }
    await q(`UPDATE recibos rc SET total = COALESCE((SELECT sum(monto) FROM pagos WHERE recibo_id = rc.id), 0) WHERE rc.total = 0`);
  }

  /** Códigos del catálogo (TRA/PAQ/PRO): se asignan a los registros que aún no tienen, en orden de creación. */
  private async ensureCodes() {
    // Contabilidad: N.º de recibo para los pagos anteriores (en orden de fecha) y vínculo compra ↔ recibo de pago
    const pays: { id: string }[] = await this.ds.query(`SELECT id FROM pagos WHERE numero_recibo IS NULL ORDER BY pagado_el, "createdAt", id`);
    for (const r of pays) await this.ds.query(`UPDATE pagos SET numero_recibo = nextval('secuencia_recibo') WHERE id = $1`, [r.id]);
    await this.ensureReceipts();
    await this.ds.query(`UPDATE tratamientos_paciente tp SET nota_venta_id = nv.id FROM notas_venta nv
      WHERE tp.nota_venta_id IS NULL AND nv.paciente_id = tp.paciente_id AND abs(extract(epoch FROM (nv."createdAt" - tp."createdAt"))) < 5`);
    // Promociones anteriores (solo tenían porcentaje): pasan al nuevo formato tipo + valor
    await this.ds.query(`UPDATE promociones SET valor = porcentaje_descuento WHERE tipo_promocion = 'percent' AND valor = 0 AND porcentaje_descuento > 0`);
    await this.ds.query(`UPDATE tratamientos SET sesiones = 1 WHERE sesiones <> 1`); // las sesiones ahora se manejan solo en los paquetes
    // Productos: categorías de la lista (a partir del antiguo texto libre) y código automático PRD
    const oldCats: { c: string }[] = await this.ds.query(`SELECT DISTINCT btrim(categoria) c FROM productos WHERE categoria_id IS NULL AND categoria IS NOT NULL AND btrim(categoria) <> ''`);
    for (const { c } of oldCats) {
      let [cat] = await this.ds.query(`SELECT id FROM categorias_producto WHERE lower(nombre) = lower($1) LIMIT 1`, [c]);
      if (!cat) [cat] = await this.ds.query(`INSERT INTO categorias_producto (id, codigo, nombre, activo, "createdAt", "updatedAt") VALUES (gen_random_uuid(), 'CPR-' || lpad(nextval('secuencia_codigo_cat_producto')::text, 4, '0'), $1, true, now(), now()) RETURNING id`, [c]);
      await this.ds.query(`UPDATE productos SET categoria_id = $1 WHERE categoria_id IS NULL AND lower(btrim(categoria)) = lower($2)`, [cat.id, c]);
    }
    await this.ds.query(`UPDATE productos SET categoria = NULL WHERE categoria_id IS NOT NULL AND categoria IS NOT NULL`);
    for (const [table, seq, prefix] of [['productos', 'secuencia_codigo_producto', 'PRD'], ['categorias_producto', 'secuencia_codigo_cat_producto', 'CPR'], ['tratamientos', 'secuencia_codigo_tratamiento', 'TRA'], ['paquetes_tratamiento', 'secuencia_codigo_paquete', 'PAQ'], ['promociones', 'secuencia_codigo_promocion', 'PRO'], ['valoraciones', 'secuencia_codigo_valoracion', 'VAL']]) {
      const rows: { id: string }[] = await this.ds.query(`SELECT id FROM ${table} WHERE codigo IS NULL ORDER BY "createdAt", id`);
      for (const r of rows) await this.ds.query(`UPDATE ${table} SET codigo = $1 || '-' || lpad(nextval('${seq}')::text, 4, '0') WHERE id = $2`, [prefix, r.id]);
    }
    // Lotes: código automático PRD-0001-L{n}. Los lotes anteriores se renumeran
    const oldLots: { id: string; pid: string; code: string; lot: string }[] = await this.ds.query(
      `SELECT b.id, b.producto_id pid, p.codigo code, b.codigo_lote lot FROM lotes_producto b JOIN productos p ON p.id = b.producto_id
        WHERE p.codigo IS NOT NULL AND b.codigo_lote !~ ('^' || p.codigo || '-L[0-9]+$') ORDER BY b.producto_id, b."createdAt"`);
    for (const b of oldLots) {
      const [{ n }] = await this.ds.query(`WITH u AS (UPDATE productos SET contador_lotes = contador_lotes + 1 WHERE id = $1 RETURNING contador_lotes n) SELECT n FROM u`, [b.pid]);
      await this.ds.query(`UPDATE lotes_producto SET codigo_lote = $1 WHERE id = $2`, [`${b.code}-L${n}`, b.id]);
    }
  }

  /** Bases anteriores: asigna el nombre de usuario de prueba a los usuarios de ejemplo que aún no lo tienen. */
  private async ensureUsernames() {
    const repo = this.ds.getRepository(User);
    for (const t of TEST_USERS) {
      const u = await repo.findOneBy({ email: t.email });
      if (u && !u.username && !(await repo.findOneBy({ username: t.username }))) await repo.update(u.id, { username: t.username });
    }
  }

  /**
   * Migración idempotente: todo teléfono guardado sin prefijo internacional ("71234567") pasa a E.164 ("+59171234567"),
   * asumiendo Bolivia. Los que ya son internacionales o no se pueden interpretar se dejan intactos.
   */
  private async ensurePhones() {
    const targets: [string, string[]][] = [
      ['usuarios', ['telefono']], ['fisioterapeutas', ['telefono']], ['pacientes', ['telefono']], ['contactos_emergencia', ['telefono']],
      ['empresa', ['telefono1', 'telefono2', 'whatsapp']],
    ];
    let changed = 0;
    for (const [table, cols] of targets) {
      for (const col of cols) {
        let rows: { id: string; v: string }[] = [];
        try { rows = await this.ds.query(`SELECT id, "${col}" AS v FROM "${table}" WHERE "${col}" IS NOT NULL AND "${col}" <> '' AND "${col}" NOT LIKE '+%'`); } catch { continue; }
        for (const r of rows) {
          const e = toE164(r.v);
          if (e) { await this.ds.query(`UPDATE "${table}" SET "${col}" = $1 WHERE id = $2`, [e, r.id]); changed++; }
        }
      }
    }
    if (changed) console.log(`Teléfonos migrados a formato internacional E.164: ${changed}`);
  }

  /** Bases anteriores: crea el rol Paciente (portal) si falta. */
  /** Bases anteriores: añade el módulo «Ausencias» a los roles (una sola vez: la marca es que la clave aún no exista). */
  private async ensureAbsenceRoles() {
    const repo = this.ds.getRepository(Role);
    for (const r of await repo.find()) {
      const perms = { ...(r.permissions ?? {}) } as Record<string, string[]>;
      if ('absences' in perms) continue;
      if (r.name === 'Recepcionista') perms.absences = ['view', 'create', 'delete'];
      else if (r.name === 'Fisioterapeuta') { perms.absences = []; perms.appointments = [...new Set([...(perms.appointments ?? []), 'view', 'create', 'edit'])]; }
      else if (r.name === 'Administrador') perms.absences = [...ALL5];
      else continue;
      await repo.update(r.id, { permissions: perms });
    }
  }

  private async ensurePatientRole() {
    const repo = this.ds.getRepository(Role);
    if (!(await repo.findOneBy({ name: 'Paciente' }))) await repo.save(repo.create(ROLE_DEFS.find((r) => r.name === 'Paciente')!));
  }

  /** Crea la fila de empresa si falta y asegura que Administrador/Gerente puedan gestionarla (bases anteriores). */
  private async ensureCompany() {
    const repo = this.ds.getRepository(Company);
    if ((await repo.count()) === 0) await repo.save(repo.create({}));
    for (const name of ['Administrador']) {
      const r = await this.ds.getRepository(Role).findOneBy({ name });
      if (r && !r.permissions?.company) await this.ds.getRepository(Role).update(r.id, { permissions: { ...r.permissions, company: [...ALL5] } });
    }
  }

  private async seed(m: import('typeorm').EntityManager) {
    /* Roles y usuarios */
    const roles: Record<string, Role> = {};
    for (const r of ROLE_DEFS) roles[r.name] = await m.save(m.create(Role, r));
    const users: Record<string, User> = {};
    for (const u of TEST_USERS) {
      users[u.email] = await m.save(m.create(User, { email: u.email, username: u.username, fullName: u.fullName, roleId: roles[u.role].id, passwordHash: await bcrypt.hash(u.password, 10), active: true, permissionOverrides: u.overrides ?? null }));
    }
    const admin = users['admin@spa.test'];

    /* Fisioterapeutas */
    const carla = await m.save(m.create(Physiotherapist, { userId: users['fisio1@spa.test'].id, fullName: 'Lic. Carla Mendoza', specialties: ['Hidrocarboxiterapia', 'Carboxiterapia', 'Drenaje Linfático'], license: 'FT-1021', phone: '70011122' }));
    const andres = await m.save(m.create(Physiotherapist, { userId: users['fisio2@spa.test'].id, fullName: 'Lic. Andrés Rojas', specialties: ['Maderoterapia', 'Presoterapia', 'Electroporador Estético', 'Hidrolipoclasia'], license: 'FT-1187', phone: '70033344' }));
    // Horario de atención general del spa y feriados de Bolivia (ejemplo editable)
    await m.save(m.create(BusinessHours, {
      intervalMinutes: 30,
      weekly: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: '08:00', end: '19:00' })).concat([{ weekday: 6, start: '08:00', end: '17:00' }]),
      exceptions: [],
      holidays: [['Año Nuevo', 1, 1], ['Estado Plurinacional', 1, 22], ['Día del Trabajo', 5, 1], ['Año Nuevo Andino Amazónico', 6, 21], ['Día de la Independencia', 8, 6], ['Día de Todos los Santos', 11, 2], ['Navidad', 12, 25]]
        .map(([name, month, day]) => ({ type: 'fixed' as const, name: name as string, month: month as number, day: day as number })),
    }));
    // Horario habitual de ejemplo: lunes a sábado 08:00–12:30 y 14:00–19:00 (almuerzo en medio)
    for (const ph of [carla, andres]) for (const wd of [1, 2, 3, 4, 5, 6]) {
      await m.save(m.create(StaffSchedule, { physiotherapistId: ph.id, weekday: wd, startTime: '08:00', endTime: '12:30' }));
      await m.save(m.create(StaffSchedule, { physiotherapistId: ph.id, weekday: wd, startTime: '12:30', endTime: '14:00', kind: 'free', breakReason: 'Almuerzo' }));
      await m.save(m.create(StaffSchedule, { physiotherapistId: ph.id, weekday: wd, startTime: '14:00', endTime: wd === 6 ? '17:00' : '19:00', breakReason: 'Almuerzo' }));
    }

    /* Catálogo */
    const T: Record<string, Treatment> = {};
    const tdefs: [string, number, number, number, string, string][] = [
      ['Hidrocarboxiterapia', 60, 8, 180, 'Flacidez, celulitis y mejora de la circulación', 'Embarazo, epilepsia, insuficiencia renal o respiratoria severa'],
      ['Presoterapia', 40, 10, 100, 'Retención de líquidos, piernas cansadas, edema', 'Trombosis venosa, infecciones agudas, embarazo'],
      ['Carboxiterapia', 45, 8, 150, 'Celulitis, estrías, grasa localizada', 'Embarazo, hipertensión no controlada, anticoagulantes'],
      ['Hidrolipoclasia', 50, 6, 220, 'Reducción de grasa localizada abdominal', 'Embarazo, problemas hepáticos o renales, alergia a la solución'],
      ['Electroporador Estético', 45, 6, 170, 'Rejuvenecimiento, hidratación profunda, manchas', 'Marcapasos, embarazo, lesiones cutáneas activas'],
      ['Maderoterapia', 60, 10, 130, 'Modelado corporal, reducción de medidas, celulitis', 'Várices severas, fracturas recientes, embarazo'],
      ['Drenaje Linfático', 60, 10, 120, 'Edema, post-operatorio, retención de líquidos', 'Infecciones agudas, insuficiencia cardiaca, trombosis'],
    ];
    for (const [name, durationMinutes, sessions, price, indications, contraindications] of tdefs) T[name] = await m.save(m.create(Treatment, { name, durationMinutes, sessions, price, indications, contraindications, description: indications }));
    const pkg1 = await m.save(m.create(TreatmentPackage, { name: 'Reductor Abdominal', description: 'Plan integral de reducción de abdomen', price: 2200, validityDays: 90,
      items: [{ treatmentId: T['Hidrolipoclasia'].id, sessions: 6 }, { treatmentId: T['Presoterapia'].id, sessions: 6 }, { treatmentId: T['Maderoterapia'].id, sessions: 6 }] }));
    const pkg2 = await m.save(m.create(TreatmentPackage, { name: 'Piernas Livianas', description: 'Circulación, celulitis y retención', price: 2500, validityDays: 90,
      items: [{ treatmentId: T['Presoterapia'].id, sessions: 10 }, { treatmentId: T['Drenaje Linfático'].id, sessions: 10 }, { treatmentId: T['Carboxiterapia'].id, sessions: 6 }] }));
    const promo = await m.save(m.create(Promotion, { name: 'Promo Primavera 10%', description: '10% de descuento en paquetes', discountPercent: 10, startsOn: dstr(-20), endsOn: dstr(40) }));
    await m.save(m.create(Promotion, { name: 'Black Friday 20%', discountPercent: 20, startsOn: dstr(25), endsOn: dstr(30) }));

    /* Inventario */
    const prods: Record<string, Product> = {};
    for (const [name, unit, minStock] of [['Gas CO2 medicinal', 'litro', 20], ['Gel conductor', 'frasco', 3], ['Aceite de maderoterapia', 'frasco', 4], ['Solución lipolítica', 'ampolla', 10], ['Ampolla drenante', 'ampolla', 10], ['Guantes descartables', 'par', 50]] as [string, string, number][]) {
      prods[name] = await m.save(m.create(Product, { name, unit, minStock, ...(name === 'Aceite de maderoterapia' ? { forSale: true, salePrice: 85 } : name === 'Gel conductor' ? { forSale: true, salePrice: 60 } : {}) }));
    }
    const stock = (p: string, lot: string, qty: number, exp: string | undefined) => this.inv.addStock(m, { productId: prods[p].id, quantity: qty, expiresAt: exp, reason: 'Stock inicial', userId: admin.id });
    await stock('Gas CO2 medicinal', 'CO2-2511', 120, dstr(400));
    await stock('Gel conductor', 'GEL-2601', 10, dstr(300));
    await stock('Aceite de maderoterapia', 'ACE-2603', 3, dstr(250));          // bajo el mínimo
    await stock('Solución lipolítica', 'LIP-2610', 25, dstr(20));              // por vencer
    await stock('Solución lipolítica', 'LIP-2702', 40, dstr(400));
    await stock('Ampolla drenante', 'DRE-2509', 5, dstr(-10));                // vencido
    await stock('Ampolla drenante', 'DRE-2606', 30, dstr(200));
    await stock('Guantes descartables', 'GUA-2604', 300, dstr(500));

    /* Helpers de datos clínicos */
    const mkPatient = async (n: number, d: Partial<Patient>) => m.save(m.create(Patient, { code: 'PAC-' + String(n).padStart(6, '0'), ...d } as any));
    const mkPT = (patientId: string, treatment: string, total: number, o: Partial<PatientTreatment> = {}) =>
      m.save(m.create(PatientTreatment, { patientId, treatmentId: T[treatment].id, totalSessions: total, usedSessions: 0, status: 'active', startDate: dstr(0), expiresAt: dstr(90), ...o } as any));
    const mkSessions = async (pt: PatientTreatment, physio: Physiotherapist, daysAgo: number[], evo: string[]) => {
      for (let i = 0; i < daysAgo.length; i++) {
        await m.save(m.create(Session, { patientId: pt.patientId, patientTreatmentId: pt.id, treatmentId: pt.treatmentId, physiotherapistId: physio.id, sessionAt: at(-daysAgo[i], 10 + (i % 5)), sessionNumber: i + 1,
          observations: 'Sesión sin complicaciones. Paciente tolera bien el tratamiento.', recommendations: 'Hidratación abundante (2 L/día) y evitar sol directo 24 h.', evolution: evo[i % evo.length] } as any));
      }
      pt.usedSessions = daysAgo.length;
      pt.status = pt.usedSessions >= pt.totalSessions ? 'finished' : 'in_progress';
      await m.save(pt);
    };
    const evo = ['Piel más firme, leve disminución de volumen.', 'Menor retención de líquidos referida por la paciente.', 'Mejora visible en la textura de la piel.', 'Reducción de medidas respecto a la valoración previa.'];

    /* ── Paciente 1: María (en tratamiento, paquete) ── */
    const maria = await mkPatient(1, { firstName: 'María Fernanda', lastName: 'Quispe Mamani', documentId: '6543210 LP', birthDate: '1991-04-12', gender: 'F', phone: '71234567', email: 'maria.quispe@example.com', address: 'Calle 21 de Calacoto #345, La Paz', occupation: 'Contadora', status: 'active', generalNotes: 'Prefiere citas por la tarde.' });
    await m.save(m.create(EmergencyContact, { patientId: maria.id, name: 'Jorge Quispe', relationship: 'Esposo', phone: '71230001' }));
    await m.save(m.create(MedicalRecord, { patientId: maria.id, history: 'Dos cesáreas (2016, 2019). Sin enfermedades crónicas.', allergies: 'Penicilina', medications: 'Anticonceptivo oral', contraindications: 'Evitar carboxiterapia en zona de cicatriz reciente', bloodType: 'O+', surgeries: 'Cesárea x2' }));
    await m.save(m.create(InformedConsent, { patientId: maria.id, title: 'Consentimiento Hidrolipoclasia', treatmentId: T['Hidrolipoclasia'].id, status: 'signed', signedAt: at(-50, 9) }));
    await m.save(m.create(Assessment, { patientId: maria.id, physiotherapistId: carla.id, type: 'initial', assessedOn: dstr(-50), diagnosis: 'Adiposidad localizada abdominal grado II, flacidez leve.', goals: 'Reducir 6 cm de abdomen en 3 meses.', recommendations: 'Plan Reductor Abdominal, dieta balanceada y actividad física 3x/semana.', nextReviewDate: dstr(-20) }));
    await m.save(m.create(Assessment, { patientId: maria.id, physiotherapistId: carla.id, type: 'periodic', assessedOn: dstr(-15), diagnosis: 'Adiposidad abdominal grado I-II, mejoría de tono.', goals: 'Mantener ritmo; objetivo -6 cm.', results: 'Abdomen -4 cm, peso -3.2 kg.', recommendations: 'Continuar plan; añadir caminata diaria.', nextReviewDate: dstr(30) }));
    for (const [d, w, wa, ab, hi] of [[-50, 71.4, 82, 96, 104], [-35, 69.9, 80.5, 94, 103.5], [-20, 68.8, 79, 92.5, 103], [-6, 68.2, 78, 92, 102.5]] as number[][]) {
      await m.save(m.create(BodyMeasurement, { patientId: maria.id, measuredOn: dstr(d), weight: w, height: 162, bmi: Math.round((w / 1.62 ** 2) * 100) / 100, waist: wa, abdomen: ab, hip: hi, arms: 29, legs: 56 - (d + 50) / 25, extra: { Muslo: 57 - (d + 50) / 20 } } as any));
    }
    const mHidro = await mkPT(maria.id, 'Hidrolipoclasia', 6, { packageId: pkg1.id, promotionId: promo.id, startDate: dstr(-50), expiresAt: dstr(40), price: 660 });
    const mPres = await mkPT(maria.id, 'Presoterapia', 6, { packageId: pkg1.id, promotionId: promo.id, startDate: dstr(-50), expiresAt: dstr(40), price: 660 });
    const mMade = await mkPT(maria.id, 'Maderoterapia', 6, { packageId: pkg1.id, promotionId: promo.id, startDate: dstr(-50), expiresAt: dstr(40), price: 660 });
    await mkSessions(mHidro, carla, [48, 41, 34, 27, 20], evo);
    await mkSessions(mPres, andres, [47, 40, 33, 26, 19, 12], evo);
    await mkSessions(mMade, andres, [46, 39, 32], evo);
    await m.save(m.create(Appointment, { patientId: maria.id, treatmentId: T['Hidrolipoclasia'].id, patientTreatmentId: mHidro.id, physiotherapistId: carla.id, startsAt: at(0, 15), endsAt: at(0, 15, 50), status: 'confirmed' }));
    await m.save(m.create(Appointment, { patientId: maria.id, treatmentId: T['Maderoterapia'].id, patientTreatmentId: mMade.id, physiotherapistId: andres.id, startsAt: at(4, 16), endsAt: at(4, 17), status: 'scheduled' }));
    const n1 = await this.sales.create(m, { patientId: maria.id, concept: 'Paquete: Reductor Abdominal · Promo: Promo Primavera 10%', items: [{ description: 'Paquete Reductor Abdominal', quantity: 1, unitPrice: 2200 }], discount: 220, userId: admin.id, advance: { amount: 1000, method: 'transfer', reference: 'TRX-88231' } });
    await this.sales.addPayment(m, n1.id, { amount: 500, method: 'cash' }, admin.id);

    /* ── Paciente 2: Luis (sesiones agotadas, consentimiento pendiente) ── */
    const luis = await mkPatient(2, { firstName: 'Luis Alberto', lastName: 'Condori Choque', documentId: '4789012 LP', birthDate: '1984-09-30', gender: 'M', phone: '76543210', email: 'luis.condori@example.com', address: 'Av. Busch #1020, La Paz', occupation: 'Ingeniero', status: 'followup' });
    await m.save(m.create(EmergencyContact, { patientId: luis.id, name: 'Elena Choque', relationship: 'Madre', phone: '72211133' }));
    await m.save(m.create(MedicalRecord, { patientId: luis.id, history: 'Post-operatorio de rodilla izquierda (2025).', chronicConditions: 'Hipertensión controlada', medications: 'Losartán 50 mg', allergies: 'Ninguna conocida', contraindications: 'Presoterapia solo con autorización médica', bloodType: 'A+' }));
    await m.save(m.create(InformedConsent, { patientId: luis.id, title: 'Consentimiento Drenaje Linfático', treatmentId: T['Drenaje Linfático'].id, status: 'pending' }));
    await m.save(m.create(Assessment, { patientId: luis.id, physiotherapistId: carla.id, type: 'initial', assessedOn: dstr(-75), diagnosis: 'Edema residual en miembro inferior izquierdo.', goals: 'Disminuir edema y mejorar movilidad.', recommendations: 'Drenaje linfático 10 sesiones.' }));
    await m.save(m.create(BodyMeasurement, { patientId: luis.id, measuredOn: dstr(-75), weight: 88, height: 175, bmi: 28.73, waist: 95, abdomen: 99, hip: 101, arms: 33, legs: 59 }));
    await m.save(m.create(BodyMeasurement, { patientId: luis.id, measuredOn: dstr(-12), weight: 86.5, height: 175, bmi: 28.24, waist: 93, abdomen: 97, hip: 100, arms: 33, legs: 57.5 }));
    const lDre = await mkPT(luis.id, 'Drenaje Linfático', 10, { startDate: dstr(-70), expiresAt: dstr(20), price: 1200 });
    await mkSessions(lDre, carla, [68, 61, 54, 47, 40, 33, 26, 19, 12, 5], evo);
    const n2 = await this.sales.create(m, { patientId: luis.id, concept: 'Drenaje Linfático (10 sesiones)', items: [{ description: 'Drenaje Linfático x10', quantity: 1, unitPrice: 1200 }], userId: admin.id, advance: { amount: 1200, method: 'card' } });

    /* ── Paciente 3: Andrea (nueva) ── */
    const andrea = await mkPatient(3, { firstName: 'Andrea', lastName: 'Villarroel Paz', documentId: '8123456 LP', birthDate: '1996-01-22', gender: 'F', phone: '78899001', email: 'andrea.villarroel@example.com', address: 'Zona Sur, Calle 8 #12', occupation: 'Diseñadora', status: 'active' });
    await m.save(m.create(EmergencyContact, { patientId: andrea.id, name: 'Paola Paz', relationship: 'Hermana', phone: '78811122' }));
    await m.save(m.create(MedicalRecord, { patientId: andrea.id, history: 'Sin antecedentes relevantes.', allergies: 'Látex', contraindications: 'Usar guantes sin látex' }));
    await m.save(m.create(InformedConsent, { patientId: andrea.id, title: 'Consentimiento Hidrocarboxiterapia', treatmentId: T['Hidrocarboxiterapia'].id, status: 'pending' }));
    await m.save(m.create(Assessment, { patientId: andrea.id, physiotherapistId: carla.id, type: 'initial', assessedOn: dstr(-2), diagnosis: 'Celulitis grado II en glúteos y muslos.', goals: 'Mejorar textura de la piel antes de diciembre.', recommendations: 'Hidrocarboxiterapia 8 sesiones.', nextReviewDate: dstr(28) }));
    await m.save(m.create(BodyMeasurement, { patientId: andrea.id, measuredOn: dstr(-2), weight: 62, height: 165, bmi: 22.77, waist: 70, abdomen: 77, hip: 98, arms: 26, legs: 54 }));
    const aHid = await mkPT(andrea.id, 'Hidrocarboxiterapia', 8, { startDate: dstr(-2), expiresAt: dstr(88), promotionId: promo.id, price: 1296 });
    await m.save(m.create(Appointment, { patientId: andrea.id, treatmentId: T['Hidrocarboxiterapia'].id, patientTreatmentId: aHid.id, physiotherapistId: carla.id, startsAt: at(0, 11), endsAt: at(0, 12), status: 'scheduled' }));
    await m.save(m.create(Appointment, { patientId: andrea.id, treatmentId: T['Hidrocarboxiterapia'].id, patientTreatmentId: aHid.id, physiotherapistId: carla.id, startsAt: at(7, 11), endsAt: at(7, 12), status: 'scheduled' }));
    const n3 = await this.sales.create(m, { patientId: andrea.id, concept: 'Hidrocarboxiterapia (8 sesiones) · Promo: Promo Primavera 10%', items: [{ description: 'Hidrocarboxiterapia x8', quantity: 1, unitPrice: 1440 }], discount: 144, userId: admin.id, advance: { amount: 300, method: 'qr' } });

    /* ── Paciente 4: Jorge (ausente, paquete por vencer) ── */
    const jorge = await mkPatient(4, { firstName: 'Jorge', lastName: 'Mamani Flores', documentId: '5566778 LP', birthDate: '1979-06-05', gender: 'M', phone: '70707070', status: 'active' });
    await m.save(m.create(Assessment, { patientId: jorge.id, physiotherapistId: andres.id, type: 'initial', assessedOn: dstr(-80), diagnosis: 'Retención de líquidos en piernas.', goals: 'Aliviar pesadez de piernas.' }));
    const jPres = await mkPT(jorge.id, 'Presoterapia', 10, { startDate: dstr(-83), expiresAt: dstr(7), price: 1000 });
    await mkSessions(jPres, andres, [82, 75, 68, 61, 54, 47], evo);
    await m.save(m.create(Appointment, { patientId: jorge.id, treatmentId: T['Presoterapia'].id, patientTreatmentId: jPres.id, physiotherapistId: andres.id, startsAt: at(-3, 17), endsAt: at(-3, 17, 40), status: 'no_show' }));
    const n4 = await this.sales.create(m, { patientId: jorge.id, concept: 'Presoterapia (10 sesiones)', items: [{ description: 'Presoterapia x10', quantity: 1, unitPrice: 1000 }], userId: admin.id, advance: { amount: 600, method: 'cash' } });

    /* ── Paciente 5: Rosa (inactiva) ── */
    await mkPatient(5, { firstName: 'Rosa', lastName: 'Choque Apaza', documentId: '3344556 LP', birthDate: '1968-11-18', gender: 'F', phone: '72020202', status: 'inactive', generalNotes: 'Inactiva desde hace 6 meses.' });
    await m.query(`SELECT setval('secuencia_codigo_paciente', 5)`);

    /* Distribuye pagos en el tiempo para que el gráfico de ingresos tenga historia */
    await m.query(`UPDATE pagos SET pagado_el = now() - interval '40 days' WHERE nota_venta_id = $1 AND monto = 1000`, [n1.id]);
    await m.query(`UPDATE notas_venta SET vendida_el = CURRENT_DATE - 50 WHERE id = $1`, [n1.id]);
    await m.query(`UPDATE pagos SET pagado_el = now() - interval '70 days' WHERE nota_venta_id = $1`, [n2.id]);
    await m.query(`UPDATE notas_venta SET vendida_el = CURRENT_DATE - 70 WHERE id = $1`, [n2.id]);
    await m.query(`UPDATE pagos SET pagado_el = now() - interval '80 days' WHERE nota_venta_id = $1`, [n4.id]);
    await m.query(`UPDATE notas_venta SET vendida_el = CURRENT_DATE - 83 WHERE id = $1`, [n4.id]);
    void n3;

    /* Cuenta de ejemplo del portal: la primera paciente puede entrar a reservar sus citas */
    const demo = await m.findOne(Patient, { where: { code: 'PAC-000001' } });
    if (demo) await m.save(m.create(User, { email: 'paciente@spa.test', username: 'paciente', fullName: `${demo.firstName} ${demo.lastName}`, roleId: roles['Paciente'].id, patientId: demo.id, passwordHash: await bcrypt.hash('Paciente123*', 10), active: true, status: 'active' } as any));
  }
}
