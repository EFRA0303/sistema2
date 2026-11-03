import { BadRequestException, Controller, Get, Injectable, Param, Query, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser, Perm } from '../common/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../common/guards';

export interface Alert { type: string; severity: 'high' | 'medium' | 'low'; title: string; detail: string; patientId?: string; link?: string }
const full = (r: any) => `${r.firstName} ${r.lastName}`;

@Injectable()
export class InsightsService {
  constructor(private ds: DataSource) {}
  private q = (sql: string, params: any[] = []) => this.ds.query(sql, params);

  async alerts(): Promise<Alert[]> {
    const [noShowPatients, noShows, noNext, expiring, exhausted, lowStock, expiredBatches, soonBatches, consents, assess] = await Promise.all([
      this.q(`SELECT p.id, p."firstName", p."lastName", COALESCE(MAX(s."sessionAt")::date, MIN(pt."startDate")) AS last
              FROM patients p JOIN patient_treatments pt ON pt."patientId"=p.id AND pt.status IN ('active','in_progress')
              LEFT JOIN sessions s ON s."patientId"=p.id
              WHERE p."deletedAt" IS NULL AND p.status IN ('active','followup')
              GROUP BY p.id HAVING COALESCE(MAX(s."sessionAt"), MIN(pt."startDate")::timestamptz) < now() - interval '30 days'`),
      this.q(`SELECT a.id, a."patientId" AS id2, a."startsAt", p."firstName", p."lastName" FROM appointments a JOIN patients p ON p.id=a."patientId"
              WHERE a.status='no_show' AND a."startsAt" > now() - interval '14 days' ORDER BY a."startsAt" DESC`),
      this.q(`SELECT p.id, p."firstName", p."lastName" FROM patients p
              WHERE p."deletedAt" IS NULL AND p.status IN ('active','followup')
                AND EXISTS (SELECT 1 FROM patient_treatments pt WHERE pt."patientId"=p.id AND pt.status IN ('active','in_progress') AND pt."usedSessions" < pt."totalSessions")
                AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a."patientId"=p.id AND a."startsAt" >= now() AND a.status IN ('scheduled','confirmed'))`),
      this.q(`SELECT pt.id, pt."patientId", pt."expiresAt", pt."totalSessions"-pt."usedSessions" AS left, t.name, p."firstName", p."lastName",
                     (pt."expiresAt" < CURRENT_DATE) AS expired
              FROM patient_treatments pt JOIN treatments t ON t.id=pt."treatmentId" JOIN patients p ON p.id=pt."patientId"
              WHERE pt.status IN ('active','in_progress') AND pt."usedSessions" < pt."totalSessions" AND pt."expiresAt" <= CURRENT_DATE + 15 AND p."deletedAt" IS NULL`),
      this.q(`SELECT pt.id, pt."patientId", t.name, p."firstName", p."lastName" FROM patient_treatments pt
              JOIN treatments t ON t.id=pt."treatmentId" JOIN patients p ON p.id=pt."patientId"
              WHERE pt."usedSessions" >= pt."totalSessions" AND p."deletedAt" IS NULL AND p.status IN ('active','followup')
                AND EXISTS (SELECT 1 FROM sessions s WHERE s."patientTreatmentId"=pt.id AND s."sessionAt" > now() - interval '30 days')
                AND NOT EXISTS (SELECT 1 FROM patient_treatments o WHERE o."patientId"=pt."patientId" AND o."treatmentId"=pt."treatmentId" AND o."usedSessions" < o."totalSessions" AND o.status <> 'suspended')`),
      this.q(`SELECT id, name, unit, "currentStock"::float AS stock, "minStock"::float AS min FROM products WHERE active AND "deletedAt" IS NULL AND "currentStock" <= "minStock"`),
      this.q(`SELECT b.id, b."lotCode", b."expiresAt", b.quantity::float AS qty, pr.name FROM product_batches b JOIN products pr ON pr.id=b."productId"
              WHERE b.quantity > 0 AND b."expiresAt" < CURRENT_DATE AND pr."deletedAt" IS NULL`),
      this.q(`SELECT b.id, b."lotCode", b."expiresAt", b.quantity::float AS qty, pr.name FROM product_batches b JOIN products pr ON pr.id=b."productId"
              WHERE b.quantity > 0 AND b."expiresAt" BETWEEN CURRENT_DATE AND CURRENT_DATE + 30 AND pr."deletedAt" IS NULL`),
      this.q(`SELECT c.id, c."patientId", c.title, p."firstName", p."lastName" FROM informed_consents c JOIN patients p ON p.id=c."patientId"
              WHERE c.status='pending' AND p."deletedAt" IS NULL`),
      this.q(`WITH la AS (SELECT DISTINCT ON ("patientId") "patientId", "assessedOn", "nextReviewDate" FROM assessments ORDER BY "patientId", "assessedOn" DESC, "createdAt" DESC)
              SELECT p.id, p."firstName", p."lastName", la."assessedOn", la."nextReviewDate" FROM patients p LEFT JOIN la ON la."patientId"=p.id
              WHERE p."deletedAt" IS NULL AND p.status IN ('active','followup')
                AND (la."assessedOn" IS NULL OR la."assessedOn" < CURRENT_DATE - 60 OR la."nextReviewDate" <= CURRENT_DATE)`),
    ]);
    const out: Alert[] = [];
    const pl = (id: string) => `/patients/${id}`;
    noShowPatients.forEach((r: any) => out.push({ type: 'patient_absent', severity: 'medium', title: 'Paciente sin asistir', detail: `${full(r)} no asiste desde ${String(r.last).slice(0, 10)}`, patientId: r.id, link: pl(r.id) }));
    noShows.forEach((r: any) => out.push({ type: 'no_show', severity: 'medium', title: 'Inasistencia a cita', detail: `${full(r)} no asistió el ${new Date(r.startsAt).toLocaleDateString('es-BO')}`, patientId: r.id2, link: pl(r.id2) }));
    noNext.forEach((r: any) => out.push({ type: 'no_next_appointment', severity: 'low', title: 'Paciente sin próxima cita', detail: `${full(r)} tiene sesiones pendientes y ninguna cita agendada`, patientId: r.id, link: pl(r.id) }));
    expiring.forEach((r: any) => out.push({ type: 'package_expiring', severity: r.expired ? 'high' : 'medium', title: r.expired ? 'Paquete vencido' : 'Paquete próximo a vencer', detail: `${full(r)} · ${r.name}: ${r.left} sesión(es) pendientes, vence ${String(r.expiresAt).slice(0, 10)}`, patientId: r.patientId, link: pl(r.patientId) }));
    exhausted.forEach((r: any) => out.push({ type: 'sessions_exhausted', severity: 'low', title: 'Sesiones agotadas', detail: `${full(r)} completó todas las sesiones de ${r.name}`, patientId: r.patientId, link: pl(r.patientId) }));
    lowStock.forEach((r: any) => out.push({ type: 'low_stock', severity: r.stock <= 0 ? 'high' : 'medium', title: 'Inventario bajo', detail: `${r.name}: ${r.stock} ${r.unit} (mínimo ${r.min})`, link: '/inventory' }));
    expiredBatches.forEach((r: any) => out.push({ type: 'product_expired', severity: 'high', title: 'Producto vencido', detail: `${r.name} · lote ${r.lotCode} venció el ${String(r.expiresAt).slice(0, 10)} (${r.qty} en stock)`, link: '/inventory' }));
    soonBatches.forEach((r: any) => out.push({ type: 'product_expiring', severity: 'medium', title: 'Producto por vencer', detail: `${r.name} · lote ${r.lotCode} vence el ${String(r.expiresAt).slice(0, 10)}`, link: '/inventory' }));
    consents.forEach((r: any) => out.push({ type: 'consent_pending', severity: 'medium', title: 'Consentimiento pendiente', detail: `${full(r)}: ${r.title}`, patientId: r.patientId, link: pl(r.patientId) }));
    assess.forEach((r: any) => out.push({ type: 'assessment_due', severity: 'low', title: 'Valoración por actualizar', detail: r.assessedOn ? `${full(r)}: última valoración ${String(r.assessedOn).slice(0, 10)}` : `${full(r)}: sin valoración registrada`, patientId: r.id, link: pl(r.id) }));
    const rank = { high: 0, medium: 1, low: 2 };
    return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
  }

  async dashboard(user: AuthUser) {
    const canMoney = !!user.permissions.sales?.includes('view');
    const [kpi] = await this.q(`SELECT
        (SELECT COUNT(*)::int FROM patients WHERE "deletedAt" IS NULL AND status IN ('active','followup')) AS active_patients,
        (SELECT COUNT(*)::int FROM patients WHERE "deletedAt" IS NULL AND "createdAt" >= date_trunc('month', now())) AS new_patients_month,
        (SELECT COUNT(*)::int FROM sessions WHERE "sessionAt" >= date_trunc('month', now())) AS sessions_month,
        (SELECT COUNT(*)::int FROM appointments WHERE "startsAt"::date = CURRENT_DATE AND status <> 'cancelled') AS appointments_today,
        (SELECT COUNT(*)::int FROM patient_treatments WHERE status IN ('active','in_progress')) AS active_treatments,
        (SELECT COALESCE(SUM(amount),0)::float FROM payments WHERE "paidAt" >= date_trunc('month', now())) AS income_month,
        (SELECT COALESCE(SUM(balance),0)::float FROM sale_notes WHERE status IN ('pending','partial')) AS pending_balance`);
    if (!canMoney) { delete kpi.income_month; delete kpi.pending_balance; }
    const today = await this.q(`SELECT a.id, a."startsAt", a."endsAt", a.status, a."patientId", p."firstName", p."lastName", t.name AS treatment, ph."fullName" AS physio
        FROM appointments a JOIN patients p ON p.id=a."patientId" LEFT JOIN treatments t ON t.id=a."treatmentId" JOIN physiotherapists ph ON ph.id=a."physiotherapistId"
        WHERE a."startsAt"::date = CURRENT_DATE AND a.status <> 'cancelled' ORDER BY a."startsAt"`);
    const byTreatment = await this.q(`SELECT t.name AS label, COUNT(*)::int AS value FROM sessions s JOIN treatments t ON t.id=s."treatmentId"
        WHERE s."sessionAt" >= now() - interval '30 days' GROUP BY t.name ORDER BY value DESC LIMIT 8`);
    const patientsPerMonth = await this.q(`SELECT to_char(m, 'Mon YY') AS label, (SELECT COUNT(*)::int FROM patients WHERE "deletedAt" IS NULL AND date_trunc('month',"createdAt")=m) AS value
        FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m ORDER BY m`);
    const income = canMoney ? await this.q(`SELECT to_char(m, 'Mon YY') AS label, (SELECT COALESCE(SUM(amount),0)::float FROM payments WHERE date_trunc('month',"paidAt")=m) AS value
        FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m ORDER BY m`) : null;
    const alerts = await this.alerts();
    const counts: Record<string, number> = {};
    alerts.forEach((a) => (counts[a.type] = (counts[a.type] ?? 0) + 1));
    return { kpi, today, byTreatment, patientsPerMonth, income, alertCounts: counts, alertsTotal: alerts.length, topAlerts: alerts.slice(0, 6) };
  }

  /** Reportes tabulares genéricos: { title, columns, rows } */
  async report(name: string, from: string, to: string) {
    const f = from || '1900-01-01', t = to || '2999-12-31';
    const R = (title: string, columns: [string, string][], rows: any[]) => ({ title, columns: columns.map(([key, label]) => ({ key, label })), rows });
    switch (name) {
      case 'patients':
        return R('Pacientes registrados', [['code', 'Código'], ['patient', 'Paciente'], ['documentId', 'Documento'], ['phone', 'Teléfono'], ['status', 'Estado'], ['createdAt', 'Registro']],
          await this.q(`SELECT code, "firstName"||' '||"lastName" AS patient, "documentId", phone, status, "createdAt"::date AS "createdAt" FROM patients WHERE "deletedAt" IS NULL AND "createdAt"::date BETWEEN $1 AND $2 ORDER BY "createdAt" DESC`, [f, t]));
      case 'patient-status':
        return R('Pacientes activos / inactivos', [['status', 'Estado'], ['total', 'Pacientes']],
          await this.q(`SELECT status, COUNT(*)::int AS total FROM patients WHERE "deletedAt" IS NULL GROUP BY status ORDER BY total DESC`));
      case 'evolution':
        return R('Evolución de pacientes (primera vs. última medición)', [['patient', 'Paciente'], ['n', 'Mediciones'], ['first_weight', 'Peso inicial'], ['last_weight', 'Peso actual'], ['d_weight', 'Δ Peso'], ['d_waist', 'Δ Cintura'], ['d_abdomen', 'Δ Abdomen'], ['d_hip', 'Δ Cadera']],
          await this.q(`WITH m AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY "patientId" ORDER BY "measuredOn", "createdAt") a, ROW_NUMBER() OVER (PARTITION BY "patientId" ORDER BY "measuredOn" DESC, "createdAt" DESC) z
                          FROM body_measurements WHERE "measuredOn" BETWEEN $1 AND $2)
                        SELECT p."firstName"||' '||p."lastName" AS patient, COUNT(*)::int AS n,
                          MAX(CASE WHEN a=1 THEN weight END)::float AS first_weight, MAX(CASE WHEN z=1 THEN weight END)::float AS last_weight,
                          (MAX(CASE WHEN z=1 THEN weight END)-MAX(CASE WHEN a=1 THEN weight END))::float AS d_weight,
                          (MAX(CASE WHEN z=1 THEN waist END)-MAX(CASE WHEN a=1 THEN waist END))::float AS d_waist,
                          (MAX(CASE WHEN z=1 THEN abdomen END)-MAX(CASE WHEN a=1 THEN abdomen END))::float AS d_abdomen,
                          (MAX(CASE WHEN z=1 THEN hip END)-MAX(CASE WHEN a=1 THEN hip END))::float AS d_hip
                        FROM m JOIN patients p ON p.id=m."patientId" GROUP BY p.id ORDER BY patient`, [f, t]));
      case 'sessions':
        return R('Historial de sesiones', [['at', 'Fecha'], ['patient', 'Paciente'], ['treatment', 'Tratamiento'], ['n', 'N° sesión'], ['physio', 'Fisioterapeuta'], ['evolution', 'Evolución']],
          await this.q(`SELECT to_char(s."sessionAt",'YYYY-MM-DD HH24:MI') AS at, p."firstName"||' '||p."lastName" AS patient, t.name AS treatment, s."sessionNumber" AS n, ph."fullName" AS physio, s.evolution
                        FROM sessions s JOIN patients p ON p.id=s."patientId" JOIN treatments t ON t.id=s."treatmentId" JOIN physiotherapists ph ON ph.id=s."physiotherapistId"
                        WHERE s."sessionAt"::date BETWEEN $1 AND $2 ORDER BY s."sessionAt" DESC`, [f, t]));
      case 'treatments':
        return R('Historial de tratamientos', [['patient', 'Paciente'], ['treatment', 'Tratamiento'], ['status', 'Estado'], ['progress', 'Progreso'], ['startDate', 'Inicio'], ['expiresAt', 'Vence']],
          await this.q(`SELECT p."firstName"||' '||p."lastName" AS patient, t.name AS treatment, pt.status, pt."usedSessions"||'/'||pt."totalSessions" AS progress, pt."startDate", pt."expiresAt"
                        FROM patient_treatments pt JOIN patients p ON p.id=pt."patientId" JOIN treatments t ON t.id=pt."treatmentId" WHERE pt."startDate" BETWEEN $1 AND $2 ORDER BY pt."startDate" DESC`, [f, t]));
      case 'photos':
        return R('Fotografías de evolución por paciente', [['patient', 'Paciente'], ['before', 'Antes'], ['during', 'Durante'], ['after', 'Después'], ['last', 'Última foto']],
          await this.q(`SELECT p."firstName"||' '||p."lastName" AS patient, COUNT(*) FILTER (WHERE f.stage='before')::int AS before, COUNT(*) FILTER (WHERE f.stage='during')::int AS during,
                          COUNT(*) FILTER (WHERE f.stage='after')::int AS after, MAX(f."takenAt") AS last FROM patient_files f JOIN patients p ON p.id=f."patientId"
                        WHERE f.kind='photo' AND f."takenAt" BETWEEN $1 AND $2 GROUP BY p.id ORDER BY patient`, [f, t]));
      case 'top-treatments':
        return R('Tratamientos más solicitados', [['treatment', 'Tratamiento'], ['sold', 'Pacientes que lo adquirieron'], ['sessions', 'Sesiones realizadas']],
          await this.q(`SELECT t.name AS treatment, COUNT(DISTINCT pt."patientId")::int AS sold,
                          (SELECT COUNT(*)::int FROM sessions s WHERE s."treatmentId"=t.id AND s."sessionAt"::date BETWEEN $1 AND $2) AS sessions
                        FROM treatments t LEFT JOIN patient_treatments pt ON pt."treatmentId"=t.id AND pt."startDate" BETWEEN $1 AND $2 GROUP BY t.id ORDER BY sold DESC, sessions DESC`, [f, t]));
      case 'physios':
        return R('Rendimiento de fisioterapeutas', [['physio', 'Fisioterapeuta'], ['sessions', 'Sesiones'], ['patients', 'Pacientes atendidos'], ['appointments', 'Citas'], ['no_show', 'Inasistencias']],
          await this.q(`SELECT ph."fullName" AS physio,
                          (SELECT COUNT(*)::int FROM sessions s WHERE s."physiotherapistId"=ph.id AND s."sessionAt"::date BETWEEN $1 AND $2) AS sessions,
                          (SELECT COUNT(DISTINCT s."patientId")::int FROM sessions s WHERE s."physiotherapistId"=ph.id AND s."sessionAt"::date BETWEEN $1 AND $2) AS patients,
                          (SELECT COUNT(*)::int FROM appointments a WHERE a."physiotherapistId"=ph.id AND a."startsAt"::date BETWEEN $1 AND $2) AS appointments,
                          (SELECT COUNT(*)::int FROM appointments a WHERE a."physiotherapistId"=ph.id AND a.status='no_show' AND a."startsAt"::date BETWEEN $1 AND $2) AS no_show
                        FROM physiotherapists ph WHERE ph."deletedAt" IS NULL ORDER BY sessions DESC`, [f, t]));
      case 'inventory':
        return R('Inventario crítico', [['product', 'Producto'], ['issue', 'Situación'], ['detail', 'Detalle']],
          await this.q(`SELECT name AS product, 'Stock bajo' AS issue, "currentStock"||' / mín. '||"minStock" AS detail FROM products WHERE active AND "deletedAt" IS NULL AND "currentStock" <= "minStock"
                        UNION ALL SELECT pr.name, CASE WHEN b."expiresAt" < CURRENT_DATE THEN 'Vencido' ELSE 'Por vencer' END, 'Lote '||b."lotCode"||' · '||b."expiresAt"||' · '||b.quantity
                        FROM product_batches b JOIN products pr ON pr.id=b."productId" WHERE b.quantity > 0 AND b."expiresAt" <= CURRENT_DATE + 30 AND pr."deletedAt" IS NULL ORDER BY 2, 1`));
      case 'income':
        return R('Ingresos por notas de venta (cobros)', [['at', 'Fecha'], ['number', 'Nota'], ['patient', 'Paciente'], ['method', 'Método'], ['type', 'Tipo'], ['amount', 'Monto']],
          await this.q(`SELECT to_char(py."paidAt",'YYYY-MM-DD HH24:MI') AS at, s.number, p."firstName"||' '||p."lastName" AS patient, py.method, py.type, py.amount::float AS amount
                        FROM payments py JOIN sale_notes s ON s.id=py."saleNoteId" JOIN patients p ON p.id=s."patientId" WHERE py."paidAt"::date BETWEEN $1 AND $2 ORDER BY py."paidAt" DESC`, [f, t]));
      default:
        throw new BadRequestException('Reporte desconocido');
    }
  }
}

@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InsightsController {
  constructor(private svc: InsightsService) {}
  @Get('dashboard') @Perm('dashboard', 'view') dashboard(@CurrentUser() u: AuthUser) { return this.svc.dashboard(u); }
  @Get('alerts') @Perm('dashboard', 'view') alerts() { return this.svc.alerts(); }
  @Get('reports/:name') @Perm('reports', 'view') report(@Param('name') n: string, @Query('from') from: string, @Query('to') to: string) {
    return this.svc.report(n, from, to);
  }
}
