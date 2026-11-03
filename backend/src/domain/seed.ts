import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import {
  Appointment, Assessment, BodyMeasurement, EmergencyContact, InformedConsent, MedicalRecord, Patient, PatientTreatment,
  Physiotherapist, Product, Promotion, Role, Session, Treatment, TreatmentPackage, User,
} from '../entities';
import { MODULES } from '../common/permissions';
import { InventoryService, SalesService, SEQUENCES_SQL } from './services';

/** Credenciales de PRUEBA. Cambiar/eliminar antes de usar en producción (SEED_ON_START=false). */
export const TEST_USERS = [
  { email: 'admin@spa.test', password: 'Admin123*', fullName: 'Administrador del Sistema', role: 'Administrador' },
  { email: 'gerente@spa.test', password: 'Gerente123*', fullName: 'Gabriela Gerente', role: 'Gerente' },
  { email: 'recepcion@spa.test', password: 'Recepcion123*', fullName: 'Rosa Recepción', role: 'Recepcionista' },
  { email: 'fisio1@spa.test', password: 'Fisio123*', fullName: 'Lic. Carla Mendoza', role: 'Fisioterapeuta' },
  { email: 'fisio2@spa.test', password: 'Fisio123*', fullName: 'Lic. Andrés Rojas', role: 'Fisioterapeuta' },
  { email: 'auxiliar@spa.test', password: 'Auxiliar123*', fullName: 'Alicia Auxiliar', role: 'Auxiliar' },
  { email: 'contabilidad@spa.test', password: 'Conta123*', fullName: 'Camilo Contabilidad', role: 'Contabilidad' },
];

const ALL5 = ['view', 'create', 'edit', 'delete', 'authorize'];
const P = (spec: Record<string, string>) => {
  const map: Record<string, string> = { v: 'view', c: 'create', e: 'edit', d: 'delete', a: 'authorize' };
  return Object.fromEntries(Object.entries(spec).map(([m, s]) => [m, [...s].map((x) => map[x])]));
};
const everything = Object.fromEntries(Object.keys(MODULES).map((m) => [m, [...ALL5]]));

export const ROLE_DEFS: { name: string; description: string; permissions: Record<string, string[]> }[] = [
  { name: 'Administrador', description: 'Acceso total', permissions: everything },
  { name: 'Gerente', description: 'Gestión completa, sin eliminar usuarios', permissions: { ...everything, users: ['view', 'create', 'edit'], audit: ['view'] } },
  { name: 'Recepcionista', description: 'Pacientes, citas y cobros', permissions: P({
      dashboard: 'v', patients: 'vce', files: 'vc', consents: 'vce', assessments: 'v', measurements: 'v', 'patient-treatments': 'vce',
      sessions: 'v', appointments: 'vce', catalog: 'v', physiotherapists: 'v', sales: 'vce' }) },
  { name: 'Fisioterapeuta', description: 'Atención clínica del paciente', permissions: P({
      dashboard: 'v', patients: 've', files: 'vce', consents: 'vce', assessments: 'vce', measurements: 'vce', 'patient-treatments': 've',
      sessions: 'vce', appointments: 've', catalog: 'v', physiotherapists: 'v', inventory: 'v' }) },
  { name: 'Auxiliar', description: 'Apoyo en sala: medidas, sesiones e inventario', permissions: P({
      dashboard: 'v', patients: 'v', files: 'vc', consents: 'v', assessments: 'v', measurements: 'vc', 'patient-treatments': 'v',
      sessions: 'vc', appointments: 'v', catalog: 'v', inventory: 'vc' }) },
  { name: 'Contabilidad', description: 'Notas de venta, cobros y reportes', permissions: P({
      dashboard: 'v', patients: 'v', 'patient-treatments': 'v', catalog: 'v', sales: 'vcea', reports: 'v' }) },
];

const dstr = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };
const at = (offset: number, h: number, min = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(h, min, 0, 0); return d; };

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  constructor(private ds: DataSource, private inv: InventoryService, private sales: SalesService) {}

  async onApplicationBootstrap() {
    for (const sql of SEQUENCES_SQL) await this.ds.query(sql);
    if (process.env.SEED_ON_START === 'false') return;
    if ((await this.ds.getRepository(Role).count()) > 0) return;
    console.log('Base de datos vacía: cargando datos de prueba…');
    await this.ds.transaction((m) => this.seed(m));
    console.log('Datos de prueba cargados.');
  }

  private async seed(m: import('typeorm').EntityManager) {
    /* Roles y usuarios */
    const roles: Record<string, Role> = {};
    for (const r of ROLE_DEFS) roles[r.name] = await m.save(m.create(Role, r));
    const users: Record<string, User> = {};
    for (const u of TEST_USERS) {
      users[u.email] = await m.save(m.create(User, { email: u.email, fullName: u.fullName, roleId: roles[u.role].id, passwordHash: await bcrypt.hash(u.password, 10), active: true }));
    }
    const admin = users['admin@spa.test'];

    /* Fisioterapeutas */
    const carla = await m.save(m.create(Physiotherapist, { userId: users['fisio1@spa.test'].id, fullName: 'Lic. Carla Mendoza', specialties: ['Hidrocarboxiterapia', 'Carboxiterapia', 'Drenaje Linfático'], license: 'FT-1021', phone: '70011122' }));
    const andres = await m.save(m.create(Physiotherapist, { userId: users['fisio2@spa.test'].id, fullName: 'Lic. Andrés Rojas', specialties: ['Maderoterapia', 'Presoterapia', 'Electroporador Estético', 'Hidrolipoclasia'], license: 'FT-1187', phone: '70033344' }));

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
    for (const [name, unit, minStock, sku] of [['Gas CO2 medicinal', 'litro', 20, 'CO2-MED'], ['Gel conductor', 'frasco', 3, 'GEL-001'], ['Aceite de maderoterapia', 'frasco', 4, 'ACE-001'], ['Solución lipolítica', 'ampolla', 10, 'LIP-001'], ['Ampolla drenante', 'ampolla', 10, 'DRE-001'], ['Guantes descartables', 'par', 50, 'GUA-001']] as [string, string, number, string][]) {
      prods[name] = await m.save(m.create(Product, { name, unit, minStock, sku }));
    }
    const stock = (p: string, lot: string, qty: number, exp: string | undefined) => this.inv.addStock(m, { productId: prods[p].id, lotCode: lot, quantity: qty, expiresAt: exp, reason: 'Stock inicial', userId: admin.id });
    await stock('Gas CO2 medicinal', 'CO2-L1', 120, dstr(400));
    await stock('Gel conductor', 'GEL-L1', 10, dstr(300));
    await stock('Aceite de maderoterapia', 'ACE-L1', 3, dstr(250));          // bajo el mínimo
    await stock('Solución lipolítica', 'LIP-L1', 25, dstr(20));              // por vencer
    await stock('Solución lipolítica', 'LIP-L2', 40, dstr(400));
    await stock('Ampolla drenante', 'DRE-OLD', 5, dstr(-10));                // vencido
    await stock('Ampolla drenante', 'DRE-L2', 30, dstr(200));
    await stock('Guantes descartables', 'GUA-L1', 300, dstr(500));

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
    await m.query(`SELECT setval('patient_code_seq', 5)`);

    /* Distribuye pagos en el tiempo para que el gráfico de ingresos tenga historia */
    await m.query(`UPDATE payments SET "paidAt" = now() - interval '40 days' WHERE "saleNoteId" = $1 AND amount = 1000`, [n1.id]);
    await m.query(`UPDATE sale_notes SET "soldOn" = CURRENT_DATE - 50 WHERE id = $1`, [n1.id]);
    await m.query(`UPDATE payments SET "paidAt" = now() - interval '70 days' WHERE "saleNoteId" = $1`, [n2.id]);
    await m.query(`UPDATE sale_notes SET "soldOn" = CURRENT_DATE - 70 WHERE id = $1`, [n2.id]);
    await m.query(`UPDATE payments SET "paidAt" = now() - interval '80 days' WHERE "saleNoteId" = $1`, [n4.id]);
    await m.query(`UPDATE sale_notes SET "soldOn" = CURRENT_DATE - 83 WHERE id = $1`, [n4.id]);
    void n3;
  }
}
