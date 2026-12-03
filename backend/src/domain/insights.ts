import { AUTO_STATUS_CTE } from './patient-status';
import { BadRequestException, Controller, Get, Injectable, Param, Post, Query, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser, Perm, ownPhysio } from '../common/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../common/guards';
import { fromDb } from '../db-names';

export interface Alert {
  type: string; severity: 'high' | 'medium' | 'low'; title: string; detail: string; patientId?: string; link?: string;
  /** Para la pantalla de alertas: área, a quién o qué se refiere, antigüedad, detalle sin el nombre y la acción que corresponde */
  area?: 'agenda' | 'patients' | 'billing' | 'inventory'; name?: string; when?: string; info?: string; action?: { label: string; href: string };
  /** Aviso que el administrador marca como «visto» para que deje de aparecer */
  ack?: { label: string; id: string };
  phone?: string | null; firstName?: string; lastName?: string; amount?: number;
  /** Reserva hecha por el paciente en el portal: datos para el mensaje de confirmación */
  apptStartsAt?: string; service?: string | null;
}
const full = (r: any) => `${r.firstName} ${r.lastName}`;

@Injectable()
export class InsightsService {
  constructor(private ds: DataSource) {}
  private q = async (sql: string, params: any[] = []) => fromDb(await this.ds.query(sql, params));

  async alerts(user?: AuthUser): Promise<Alert[]> {
    const scope = ownPhysio(user);   // el fisioterapeuta ve las citas por cerrar que son SUYAS; recepción/administración, todas
    const unclosed = await this.q(`SELECT a.id, a.inicio, a.fin, a.paciente_id AS "patientId", p.nombres, p.apellidos, t.nombre AS treatment, ph.nombre_completo AS physio,
        (EXTRACT(EPOCH FROM (now() - a.fin)) / 3600)::float AS "lateHours"
      FROM citas a JOIN pacientes p ON p.id=a.paciente_id LEFT JOIN tratamientos t ON t.id=a.tratamiento_id JOIN fisioterapeutas ph ON ph.id=a.fisioterapeuta_id
      WHERE a.estado IN ('scheduled','confirmed') AND a.fin < now() - interval '1 hour' AND ($1::uuid IS NULL OR a.fisioterapeuta_id = $1) ORDER BY a.fin`, [scope]);
    // Reservas hechas por el paciente en el portal que recepción aún no confirmó (el sistema no avisa solo: recepción confirma por WhatsApp)
    const portalNew = await this.q(`SELECT a.id, a.inicio, a.paciente_id AS "patientId", p.nombres, p.apellidos, t.nombre AS treatment, ph.nombre_completo AS physio
      FROM citas a JOIN pacientes p ON p.id=a.paciente_id LEFT JOIN tratamientos t ON t.id=a.tratamiento_id JOIN fisioterapeutas ph ON ph.id=a.fisioterapeuta_id
      WHERE a.estado='scheduled' AND a.inicio > now() AND a.notas LIKE '[Portal]%' AND ($1::uuid IS NULL OR a.fisioterapeuta_id = $1) ORDER BY a.inicio`, [scope]);
    const [noShowPatients, noShows, noNext, expiring, exhausted, lowStock, runningLow, expiredBatches, soonBatches, consents, assess] = await Promise.all([
      this.q(`SELECT p.id, p.nombres, p.apellidos, COALESCE(MAX(s.fecha_sesion)::date, MIN(pt.fecha_inicio)) AS last
              FROM pacientes p JOIN tratamientos_paciente pt ON pt.paciente_id=p.id AND pt.estado IN ('active','in_progress')
              LEFT JOIN sesiones s ON s.paciente_id=p.id
              WHERE p."deletedAt" IS NULL AND p.estado IN ('active','in_treatment')
              GROUP BY p.id HAVING COALESCE(MAX(s.fecha_sesion), MIN(pt.fecha_inicio)::timestamptz) < now() - interval '30 days'`),
      this.q(`SELECT a.id, a.paciente_id AS id2, a.inicio, p.nombres, p.apellidos FROM citas a JOIN pacientes p ON p.id=a.paciente_id
              WHERE a.estado='no_show' AND a.inicio > now() - interval '14 days' ORDER BY a.inicio DESC`),
      this.q(`SELECT p.id, p.nombres, p.apellidos FROM pacientes p
              WHERE p."deletedAt" IS NULL AND p.estado IN ('active','in_treatment')
                AND EXISTS (SELECT 1 FROM tratamientos_paciente pt WHERE pt.paciente_id=p.id AND pt.estado IN ('active','in_progress') AND pt.sesiones_usadas < pt.sesiones_totales)
                AND NOT EXISTS (SELECT 1 FROM citas a WHERE a.paciente_id=p.id AND a.inicio >= now() AND a.estado IN ('scheduled','confirmed'))`),
      this.q(`SELECT pt.id, pt.paciente_id, pt.vence_el, pt.sesiones_totales-pt.sesiones_usadas AS left, t.nombre, p.nombres, p.apellidos,
                     (pt.vence_el < CURRENT_DATE) AS expired
              FROM tratamientos_paciente pt JOIN tratamientos t ON t.id=pt.tratamiento_id JOIN pacientes p ON p.id=pt.paciente_id
              WHERE pt.estado IN ('active','in_progress') AND pt.sesiones_usadas < pt.sesiones_totales AND pt.vence_el <= CURRENT_DATE + 15 AND p."deletedAt" IS NULL`),
      this.q(`SELECT pt.id, pt.paciente_id, t.nombre, p.nombres, p.apellidos FROM tratamientos_paciente pt
              JOIN tratamientos t ON t.id=pt.tratamiento_id JOIN pacientes p ON p.id=pt.paciente_id
              WHERE pt.aviso_agotado_visto_el IS NULL AND pt.sesiones_usadas >= pt.sesiones_totales AND p."deletedAt" IS NULL AND p.estado IN ('active','in_treatment')
                AND EXISTS (SELECT 1 FROM sesiones s WHERE s.tratamiento_paciente_id=pt.id AND s.fecha_sesion > now() - interval '30 days')
                AND NOT EXISTS (SELECT 1 FROM tratamientos_paciente o WHERE o.paciente_id=pt.paciente_id AND o.tratamiento_id=pt.tratamiento_id AND o.sesiones_usadas < o.sesiones_totales AND o.estado <> 'suspended')`),
      this.q(`SELECT id, nombre, unidad, stock_actual::float AS stock, stock_minimo::float AS min FROM productos WHERE activo AND "deletedAt" IS NULL AND stock_actual <= stock_minimo`),
      this.q(`SELECT id, nombre, unidad, stock_actual::float AS stock, aviso_agotarse_el AS "at", aviso_agotarse_por AS "by" FROM productos WHERE activo AND "deletedAt" IS NULL AND aviso_agotarse_el IS NOT NULL ORDER BY aviso_agotarse_el`),
      this.q(`SELECT b.id, b.codigo_lote, b.vence_el, b.cantidad::float AS qty, pr.nombre FROM lotes_producto b JOIN productos pr ON pr.id=b.producto_id
              WHERE b.cantidad > 0 AND b.vence_el < CURRENT_DATE AND pr."deletedAt" IS NULL`),
      this.q(`SELECT b.id, b.codigo_lote, b.vence_el, b.cantidad::float AS qty, pr.nombre FROM lotes_producto b JOIN productos pr ON pr.id=b.producto_id
              WHERE b.cantidad > 0 AND b.vence_el BETWEEN CURRENT_DATE AND CURRENT_DATE + 30 AND pr."deletedAt" IS NULL`),
      this.q(`SELECT c.id, c.paciente_id, c.titulo, p.nombres, p.apellidos FROM consentimientos_informados c JOIN pacientes p ON p.id=c.paciente_id
              WHERE c.estado='pending' AND p."deletedAt" IS NULL`),
      this.q(`WITH la AS (SELECT DISTINCT ON (paciente_id) paciente_id, valorada_el, proxima_revision FROM valoraciones ORDER BY paciente_id, valorada_el DESC, "createdAt" DESC)
              SELECT p.id, p.nombres, p.apellidos, la.valorada_el, la.proxima_revision FROM pacientes p LEFT JOIN la ON la.paciente_id=p.id
              WHERE p."deletedAt" IS NULL AND p.estado IN ('active','in_treatment')
                AND (la.valorada_el IS NULL OR la.valorada_el < CURRENT_DATE - 60 OR la.proxima_revision <= CURRENT_DATE)`),
    ]);
    const out: Alert[] = [];
    const pl = (id: string, tab?: string) => `/patients/${id}${tab ? `?tab=${tab}` : ''}`;
    const iso = (d: any) => (d instanceof Date ? new Date(d.getTime() - 4 * 3600000).toISOString() : String(d)).slice(0, 10);   // día en La Paz (UTC-4)
    const dmy = (d: any) => iso(d).split('-').reverse().join('/');
    const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
    const dShort = (d: any) => { const x = iso(d); return `${DOW[new Date(x + 'T12:00:00Z').getUTCDay()]} ${x.slice(8)}/${x.slice(5, 7)}`; };
    const todayIso = iso(new Date());
    const daysSince = (d: any) => Math.round((Date.parse(todayIso) - Date.parse(iso(d))) / 86400000);
    const ago = (n: number) => (n <= 0 ? 'hoy' : n === 1 ? 'hace 1 día' : `hace ${n} días`);
    const inDays = (n: number) => (n <= 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${n} días`);
    const canInv = !user || user.role === 'Administrador' || !!user.permissions?.inventory?.includes('view');
    const book = (id: string) => ({ label: 'Agendar cita', href: pl(id, 'appointments') });

    unclosed.forEach((r: any) => { const d = Math.floor(r.lateHours / 24); const late = d >= 1 ? ago(d) : `hace ${Math.max(1, Math.floor(r.lateHours))} h`;
      out.push({ type: 'appointment_unclosed', severity: r.lateHours >= 24 ? 'high' : 'medium', title: 'Cita por cerrar', area: 'agenda', name: full(r), when: late, patientId: r.patientId, link: '/appointments?tab=unclosed',
        detail: `${full(r)} · ${r.treatment ?? 'Cita'} · ${r.physio} · terminó ${late}${r.lateHours >= 24 ? ' · verificar qué ocurrió' : ': registre si asistió o no asistió'}`,
        info: `${r.treatment ?? 'Cita'} · ${r.physio} · terminó el ${dShort(r.endsAt)}${r.lateHours >= 24 ? ' · verificar qué ocurrió' : ' · registre si asistió o no asistió'}`, action: { label: 'Cerrar cita', href: '/appointments?tab=unclosed' } }); });
    portalNew.forEach((r: any) => out.push({ type: 'portal_booking', severity: 'medium', title: 'Reserva nueva del portal', area: 'agenda', name: full(r), when: inDays(Math.round((Date.parse(iso(r.startsAt)) - Date.parse(todayIso)) / 86400000)), patientId: r.patientId, link: '/appointments',
      detail: `${full(r)} reservó ${r.treatment ?? 'una cita'} el ${dmy(r.startsAt)}`, info: `Reservó ${r.treatment ?? 'una cita'} para el ${dShort(r.startsAt)} con ${r.physio}. Confírmela por WhatsApp y márquela como confirmada.`,
      apptStartsAt: new Date(r.startsAt).toISOString(), service: r.treatment, action: { label: 'Confirmar cita', href: '/appointments' } }));
    noShows.forEach((r: any) => out.push({ type: 'no_show', severity: 'medium', title: 'Inasistencia', area: 'agenda', name: full(r), when: ago(daysSince(r.startsAt)), patientId: r.id2, link: pl(r.id2),
      detail: `${full(r)} no asistió el ${dmy(r.startsAt)}`, info: `No asistió a su cita del ${dShort(r.startsAt)}. Contáctelo para reprogramar.`, action: { label: 'Reprogramar', href: pl(r.id2, 'appointments') } }));
    noShowPatients.forEach((r: any) => out.push({ type: 'patient_absent', severity: 'medium', title: 'Paciente sin asistir', area: 'patients', name: full(r), when: `${daysSince(r.last)} días`, patientId: r.id, link: pl(r.id),
      detail: `${full(r)} no asiste desde ${dmy(r.last)}`, info: `Su última visita fue el ${dmy(r.last)} y tiene un tratamiento en curso.`, action: book(r.id) }));
    expiring.forEach((r: any) => { const n = -daysSince(r.expiresAt);
      out.push({ type: 'package_expiring', severity: r.expired ? 'high' : 'medium', title: r.expired ? 'Paquete vencido' : 'Paquete por vencer', area: 'patients', name: full(r), when: r.expired ? ago(-n) : inDays(n), patientId: r.patientId, link: pl(r.patientId),
        detail: `${full(r)} · ${r.name}: ${r.left} sesión(es) pendientes, vence ${dmy(r.expiresAt)}`, info: `${r.name} · ${r.left === 1 ? 'queda 1 sesión' : `quedan ${r.left} sesiones`} · ${r.expired ? 'venció' : 'vence'} el ${dmy(r.expiresAt)}`, action: book(r.patientId) }); });
    noNext.forEach((r: any) => out.push({ type: 'no_next_appointment', severity: 'low', title: 'Sin próxima cita', area: 'patients', name: full(r), patientId: r.id, link: pl(r.id),
      detail: `${full(r)} tiene sesiones pendientes y ninguna cita agendada`, info: 'Tiene sesiones pendientes y ninguna cita agendada.', action: book(r.id) }));
    exhausted.forEach((r: any) => out.push({ type: 'sessions_exhausted', severity: 'low', title: 'Sesiones agotadas', area: 'patients', name: full(r), patientId: r.patientId, link: pl(r.patientId),
      detail: `${full(r)} completó todas las sesiones de ${r.name}`, info: `Completó todas sus sesiones de ${r.name}. Puede volver cuando desee.`, ack: { label: 'Visto', id: r.id } }));
    consents.forEach((r: any) => out.push({ type: 'consent_pending', severity: 'medium', title: 'Consentimiento pendiente', area: 'patients', name: full(r), patientId: r.patientId, link: pl(r.patientId),
      detail: `${full(r)}: ${r.title}`, info: `${r.title} · falta la firma del paciente.`, action: { label: 'Ver consentimiento', href: pl(r.patientId, 'treatments') } }));
    assess.forEach((r: any) => out.push({ type: 'assessment_due', severity: 'low', title: 'Valoración por actualizar', area: 'patients', name: full(r), when: r.assessedOn ? ago(daysSince(r.assessedOn)) : undefined, patientId: r.id, link: pl(r.id),
      detail: r.assessedOn ? `${full(r)}: última valoración ${dmy(r.assessedOn)}` : `${full(r)}: sin valoración registrada`,
      info: r.assessedOn ? `Su última valoración fue el ${dmy(r.assessedOn)}.` : 'Aún no tiene una valoración registrada.', action: { label: 'Registrar valoración', href: pl(r.id, 'assessments') } }));
    if (canInv) {
      expiredBatches.forEach((r: any) => out.push({ type: 'product_expired', severity: 'high', title: 'Producto vencido', area: 'inventory', name: r.name, when: ago(daysSince(r.expiresAt)), link: '/inventory',
        detail: `${r.name} · lote ${r.lotCode} venció el ${dmy(r.expiresAt)} (${r.qty} en stock)`, info: `Lote ${r.lotCode} · venció el ${dmy(r.expiresAt)} · ${r.qty} en stock · retírelo del uso.`, action: { label: 'Ver producto', href: '/inventory' } }));
      runningLow.forEach((r: any) => out.push({ type: 'running_low', severity: 'medium', title: 'Producto por agotarse', area: 'inventory', name: r.name, when: ago(daysSince(r.at)), link: '/inventory',
        detail: `${r.name} se está agotando · avisó ${r.by ?? 'la fisioterapeuta'}`, info: `Avisó ${r.by ?? 'la fisioterapeuta'} · en inventario: ${r.stock} ${r.unit}. Se cierra al registrar la reposición.`,
        action: { label: 'Registrar entrada', href: '/inventory' }, ack: { label: 'Repuesto', id: 'p:' + r.id } }));
      lowStock.forEach((r: any) => out.push({ type: 'low_stock', severity: r.stock <= 0 ? 'high' : 'medium', title: r.stock <= 0 ? 'Sin stock' : 'Stock bajo', area: 'inventory', name: r.name, link: '/inventory',
        detail: `${r.name}: ${r.stock} ${r.unit} (mínimo ${r.min})`, info: `Quedan ${r.stock} ${r.unit} · mínimo ${r.min}`, action: { label: 'Registrar entrada', href: '/inventory' } }));
      soonBatches.forEach((r: any) => out.push({ type: 'product_expiring', severity: 'medium', title: 'Producto por vencer', area: 'inventory', name: r.name, when: inDays(-daysSince(r.expiresAt)), link: '/inventory',
        detail: `${r.name} · lote ${r.lotCode} vence el ${dmy(r.expiresAt)}`, info: `Lote ${r.lotCode} · vence el ${dmy(r.expiresAt)} · ${r.qty} en stock · úselo primero.`, action: { label: 'Ver producto', href: '/inventory' } }));
    }
    // Saldos por cobrar con más de 7 días (solo para quien ve las ventas; el fisioterapeuta no ve pagos)
    if (!scope && (!user || user.role === 'Administrador' || user.permissions?.sales?.includes('view'))) {
      const due: any[] = await this.ds.query(`SELECT nv.paciente_id "patientId", p.nombres "firstName", p.apellidos "lastName", SUM(nv.saldo)::float debt, MIN(nv.vendida_el)::text since, COUNT(*)::int n
        FROM notas_venta nv JOIN pacientes p ON p.id = nv.paciente_id WHERE nv.estado <> 'cancelled' AND nv.saldo > 0 GROUP BY 1,2,3 HAVING MIN(nv.vendida_el) < CURRENT_DATE - 7 ORDER BY 4 DESC LIMIT 30`);
      due.forEach((r) => out.push({ type: 'balance_due', severity: daysSince(r.since) > 30 ? 'high' : 'medium', title: 'Saldo por cobrar', area: 'billing', name: full(r), when: `${daysSince(r.since)} días`, patientId: r.patientId, link: pl(r.patientId),
        detail: `${full(r)} debe ${r.debt.toFixed(2)} desde hace más de 7 días`, amount: r.debt, info: `en ${r.n} ${r.n === 1 ? 'operación' : 'operaciones'} · la más antigua es del ${dmy(r.since)}`, action: { label: 'Cobrar', href: '/sales?tab=receivables' } }));
    }
    // Teléfono y nombre de pila para el botón de WhatsApp
    const ids = [...new Set(out.map((x) => x.patientId).filter(Boolean))] as string[];
    if (ids.length) {
      const ph: any[] = await this.ds.query(`SELECT id, telefono phone, nombres "firstName", apellidos "lastName" FROM pacientes WHERE id = ANY($1::uuid[])`, [ids]);
      const byId = new Map(ph.map((x) => [x.id, x]));
      for (const x of out) { const pt = x.patientId ? byId.get(x.patientId) : null; if (pt) { x.phone = pt.phone; x.firstName = pt.firstName; x.lastName = pt.lastName; } }
    }
    const rank = { high: 0, medium: 1, low: 2 };
    return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
  }

  async markExhaustedSeen(id: string) {
    if (id.startsWith('p:')) { await this.ds.query(`UPDATE productos SET aviso_agotarse_el = NULL, aviso_agotarse_por = NULL WHERE id = $1`, [id.slice(2)]); return { ok: true }; }
    const rows = await this.ds.query(`UPDATE tratamientos_paciente SET aviso_agotado_visto_el = now() WHERE id = $1 AND sesiones_usadas >= sesiones_totales RETURNING id`, [id]);
    if (!rows[0]?.length) throw new BadRequestException('Este aviso ya no corresponde');
    return { ok: true };
  }

  private lastStatusSync = 0;
  /**
   * Estado automático del paciente (ver patient-status.ts). Se ejecuta al iniciar, cada hora y tras cada cambio
   * en citas, sesiones, tratamientos o ventas. Nunca cambia a los pacientes bloqueados; los que están en pausa
   * solo vuelven a «En tratamiento» cuando se les programa una cita nueva.
   */
  async syncPatientStatus(force = false) {
    if (!force && Date.now() - this.lastStatusSync < 3600_000) return;
    this.lastStatusSync = Date.now();
    try {
      await this.ds.query(`${AUTO_STATUS_CTE(false)} UPDATE pacientes p SET estado = t.nuevo, motivo_estado = NULL, retorno_estimado = NULL, estado_desde = NULL
        FROM t WHERE t.id = p.id AND p.estado NOT IN ('blocked','paused') AND p.estado <> t.nuevo`);
      await this.ds.query(`${AUTO_STATUS_CTE(false)} UPDATE pacientes p SET estado = 'in_treatment', motivo_estado = NULL, retorno_estimado = NULL, estado_desde = NULL
        FROM t WHERE t.id = p.id AND p.estado = 'paused' AND t.future_new`);
    } catch (e) { console.error('No se pudo actualizar el estado de los pacientes', e); }
  }

  async dashboard(user: AuthUser) {
    await this.syncPatientStatus();
    const canMoney = !!user.permissions.sales?.includes('view');
    const scope = ownPhysio(user);   // el fisioterapeuta ve solo SU agenda
    const [kpi] = await this.q(`SELECT
        (SELECT COUNT(*)::int FROM pacientes WHERE "deletedAt" IS NULL AND estado IN ('active','in_treatment')) AS active_patients,
        (SELECT COUNT(*)::int FROM pacientes WHERE "deletedAt" IS NULL AND "createdAt" >= date_trunc('month', now())) AS new_patients_month,
        (SELECT COUNT(*)::int FROM sesiones WHERE fecha_sesion >= date_trunc('month', now())) AS sessions_month,
        (SELECT COUNT(*)::int FROM citas WHERE inicio::date = CURRENT_DATE AND estado <> 'cancelled' AND ($1::uuid IS NULL OR fisioterapeuta_id = $1)) AS appointments_today,
        (SELECT COUNT(*)::int FROM tratamientos_paciente WHERE estado IN ('active','in_progress')) AS active_treatments,
        (SELECT COALESCE(SUM(monto),0)::float FROM pagos WHERE pagado_el >= date_trunc('month', now())) AS income_month,
        (SELECT COALESCE(SUM(saldo),0)::float FROM notas_venta WHERE estado IN ('pending','partial')) AS pending_balance`, [scope]);
    if (!canMoney) { delete kpi.income_month; delete kpi.pending_balance; }
    const today = await this.q(`SELECT a.id, a.inicio, a.fin, a.estado, a.paciente_id, p.nombres, p.apellidos, t.nombre AS treatment, ph.nombre_completo AS physio
        FROM citas a JOIN pacientes p ON p.id=a.paciente_id LEFT JOIN tratamientos t ON t.id=a.tratamiento_id JOIN fisioterapeutas ph ON ph.id=a.fisioterapeuta_id
        WHERE a.inicio::date = CURRENT_DATE AND a.estado <> 'cancelled' AND ($1::uuid IS NULL OR a.fisioterapeuta_id = $1) ORDER BY a.inicio`, [scope]);
    const byTreatment = await this.q(`SELECT t.nombre AS label, COUNT(*)::int AS value FROM sesiones s JOIN tratamientos t ON t.id=s.tratamiento_id
        WHERE s.fecha_sesion >= now() - interval '30 days' GROUP BY t.nombre ORDER BY value DESC LIMIT 8`);
    const patientsPerMonth = await this.q(`SELECT to_char(m, 'Mon YY') AS label, (SELECT COUNT(*)::int FROM pacientes WHERE "deletedAt" IS NULL AND date_trunc('month',"createdAt")=m) AS value
        FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m ORDER BY m`);
    const income = canMoney ? await this.q(`SELECT to_char(m, 'Mon YY') AS label, (SELECT COALESCE(SUM(monto),0)::float FROM pagos WHERE date_trunc('month',pagado_el)=m) AS value
        FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m ORDER BY m`) : null;
    const alerts = await this.alerts(user);
    const counts: Record<string, number> = {};
    alerts.forEach((a) => (counts[a.type] = (counts[a.type] ?? 0) + 1));
    const scopedTo = scope ? (await this.q('SELECT nombre_completo FROM fisioterapeutas WHERE id=$1', [scope]))[0]?.fullName ?? null : null;
    return { scopedTo, kpi, today, byTreatment, patientsPerMonth, income, alertCounts: counts, alertsTotal: alerts.length, topAlerts: alerts.slice(0, 6) };
  }

  /** Reportes tabulares genéricos: { title, columns, rows } */
  async report(name: string, from: string, to: string) {
    const f = from || '1900-01-01', t = to || '2999-12-31';
    const R = (title: string, columns: [string, string, string?][], rows: any[]) => ({ title, columns: columns.map(([key, label, type]) => ({ key, label, ...(type ? { type } : {}) })), rows });
    switch (name) {
      case 'patients':
        return R('Pacientes registrados', [['code', 'Código'], ['patient', 'Paciente'], ['documentId', 'Documento'], ['phone', 'Teléfono'], ['status', 'Estado'], ['createdAt', 'Registro']],
          await this.q(`SELECT codigo, nombres||' '||apellidos AS patient, documento_identidad, telefono, estado, "createdAt"::date AS "createdAt" FROM pacientes WHERE "deletedAt" IS NULL AND "createdAt"::date BETWEEN $1 AND $2 ORDER BY "createdAt" DESC`, [f, t]));
      case 'patient-status':
        return R('Pacientes activos / inactivos', [['status', 'Estado'], ['total', 'Pacientes']],
          await this.q(`SELECT estado, COUNT(*)::int AS total FROM pacientes WHERE "deletedAt" IS NULL GROUP BY estado ORDER BY total DESC`));
      case 'evolution':
        return R('Evolución de pacientes (primera vs. última medición)', [['patient', 'Paciente'], ['n', 'Mediciones'], ['first_weight', 'Peso inicial'], ['last_weight', 'Peso actual'], ['d_weight', 'Δ Peso'], ['d_waist', 'Δ Cintura'], ['d_abdomen', 'Δ Abdomen'], ['d_hip', 'Δ Cadera']],
          await this.q(`WITH m AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY paciente_id ORDER BY medida_el, "createdAt") a, ROW_NUMBER() OVER (PARTITION BY paciente_id ORDER BY medida_el DESC, "createdAt" DESC) z
                          FROM medidas_corporales WHERE medida_el BETWEEN $1 AND $2)
                        SELECT p.nombres||' '||p.apellidos AS patient, COUNT(*)::int AS n,
                          MAX(CASE WHEN a=1 THEN peso END)::float AS first_weight, MAX(CASE WHEN z=1 THEN peso END)::float AS last_weight,
                          (MAX(CASE WHEN z=1 THEN peso END)-MAX(CASE WHEN a=1 THEN peso END))::float AS d_weight,
                          (MAX(CASE WHEN z=1 THEN cintura END)-MAX(CASE WHEN a=1 THEN cintura END))::float AS d_waist,
                          (MAX(CASE WHEN z=1 THEN abdomen END)-MAX(CASE WHEN a=1 THEN abdomen END))::float AS d_abdomen,
                          (MAX(CASE WHEN z=1 THEN cadera END)-MAX(CASE WHEN a=1 THEN cadera END))::float AS d_hip
                        FROM m JOIN pacientes p ON p.id=m.paciente_id GROUP BY p.id ORDER BY patient`, [f, t]));
      case 'sessions':
        return R('Historial de sesiones', [['at', 'Fecha'], ['patient', 'Paciente'], ['treatment', 'Tratamiento'], ['n', 'N° sesión'], ['physio', 'Fisioterapeuta'], ['evolution', 'Evolución']],
          await this.q(`SELECT to_char(s.fecha_sesion,'YYYY-MM-DD HH24:MI') AS at, p.nombres||' '||p.apellidos AS patient, t.nombre AS treatment, s.numero_sesion AS n, ph.nombre_completo AS physio, s.evolucion
                        FROM sesiones s JOIN pacientes p ON p.id=s.paciente_id JOIN tratamientos t ON t.id=s.tratamiento_id JOIN fisioterapeutas ph ON ph.id=s.fisioterapeuta_id
                        WHERE s.fecha_sesion::date BETWEEN $1 AND $2 ORDER BY s.fecha_sesion DESC`, [f, t]));
      case 'treatments':
        return R('Historial de tratamientos', [['patient', 'Paciente'], ['treatment', 'Tratamiento'], ['status', 'Estado'], ['progress', 'Progreso'], ['startDate', 'Inicio'], ['expiresAt', 'Vence']],
          await this.q(`SELECT p.nombres||' '||p.apellidos AS patient, t.nombre AS treatment, pt.estado, pt.sesiones_usadas||'/'||pt.sesiones_totales AS progress, pt.fecha_inicio, pt.vence_el
                        FROM tratamientos_paciente pt JOIN pacientes p ON p.id=pt.paciente_id JOIN tratamientos t ON t.id=pt.tratamiento_id WHERE pt.fecha_inicio BETWEEN $1 AND $2 ORDER BY pt.fecha_inicio DESC`, [f, t]));
      case 'photos':
        return R('Fotografías de evolución por paciente', [['patient', 'Paciente'], ['before', 'Antes'], ['during', 'Durante'], ['after', 'Después'], ['last', 'Última foto']],
          await this.q(`SELECT p.nombres||' '||p.apellidos AS patient, COUNT(*) FILTER (WHERE f.etapa='before')::int AS before, COUNT(*) FILTER (WHERE f.etapa='during')::int AS during,
                          COUNT(*) FILTER (WHERE f.etapa='after')::int AS after, MAX(f.tomada_el) AS last FROM archivos_paciente f JOIN pacientes p ON p.id=f.paciente_id
                        WHERE f.clase='photo' AND f.tomada_el BETWEEN $1 AND $2 GROUP BY p.id ORDER BY patient`, [f, t]));
      case 'top-treatments':
        return R('Tratamientos más solicitados', [['treatment', 'Tratamiento'], ['sold', 'Pacientes que lo adquirieron'], ['sessions', 'Sesiones realizadas']],
          await this.q(`SELECT t.nombre AS treatment, COUNT(DISTINCT pt.paciente_id)::int AS sold,
                          (SELECT COUNT(*)::int FROM sesiones s WHERE s.tratamiento_id=t.id AND s.fecha_sesion::date BETWEEN $1 AND $2) AS sessions
                        FROM tratamientos t LEFT JOIN tratamientos_paciente pt ON pt.tratamiento_id=t.id AND pt.fecha_inicio BETWEEN $1 AND $2 GROUP BY t.id ORDER BY sold DESC, sessions DESC`, [f, t]));
      case 'physios':
        return R('Rendimiento de fisioterapeutas', [['physio', 'Fisioterapeuta'], ['sessions', 'Sesiones'], ['patients', 'Pacientes atendidos'], ['appointments', 'Citas'], ['no_show', 'Inasistencias']],
          await this.q(`SELECT ph.nombre_completo AS physio,
                          (SELECT COUNT(*)::int FROM sesiones s WHERE s.fisioterapeuta_id=ph.id AND s.fecha_sesion::date BETWEEN $1 AND $2) AS sessions,
                          (SELECT COUNT(DISTINCT s.paciente_id)::int FROM sesiones s WHERE s.fisioterapeuta_id=ph.id AND s.fecha_sesion::date BETWEEN $1 AND $2) AS patients,
                          (SELECT COUNT(*)::int FROM citas a WHERE a.fisioterapeuta_id=ph.id AND a.inicio::date BETWEEN $1 AND $2) AS appointments,
                          (SELECT COUNT(*)::int FROM citas a WHERE a.fisioterapeuta_id=ph.id AND a.estado='no_show' AND a.inicio::date BETWEEN $1 AND $2) AS no_show
                        FROM fisioterapeutas ph WHERE ph."deletedAt" IS NULL ORDER BY sessions DESC`, [f, t]));
      case 'inventory':
        return R('Inventario crítico', [['product', 'Producto'], ['issue', 'Situación'], ['detail', 'Detalle']],
          await this.q(`SELECT nombre AS product, 'Stock bajo' AS issue, stock_actual||' / mín. '||stock_minimo AS detail FROM productos WHERE activo AND "deletedAt" IS NULL AND stock_actual <= stock_minimo
                        UNION ALL SELECT pr.nombre, CASE WHEN b.vence_el < CURRENT_DATE THEN 'Vencido' ELSE 'Por vencer' END, 'Lote '||b.codigo_lote||' · '||b.vence_el||' · '||b.cantidad
                        FROM lotes_producto b JOIN productos pr ON pr.id=b.producto_id WHERE b.cantidad > 0 AND b.vence_el <= CURRENT_DATE + 30 AND pr."deletedAt" IS NULL ORDER BY 2, 1`));
      case 'income':
        return R('Ingresos por recibos de pago (cobros)', [['at', 'Fecha'], ['number', 'Recibo'], ['patient', 'Paciente'], ['method', 'Método'], ['type', 'Tipo'], ['amount', 'Monto', 'money']],
          await this.q(`SELECT to_char(py.pagado_el,'YYYY-MM-DD HH24:MI') AS at, s.numero, p.nombres||' '||p.apellidos AS patient, py.metodo, py.tipo, py.monto::float AS amount
                        FROM pagos py JOIN notas_venta s ON s.id=py.nota_venta_id JOIN pacientes p ON p.id=s.paciente_id WHERE py.pagado_el::date BETWEEN $1 AND $2 ORDER BY py.pagado_el DESC`, [f, t]));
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
  @Get('alerts') @Perm('dashboard', 'view') alerts(@CurrentUser() u: AuthUser) { return this.svc.alerts(u); }
  /** Marca como visto el aviso de sesiones agotadas de un tratamiento del paciente */
  @Post('alerts/seen/:id') @Perm('dashboard', 'view')
  async seen(@Param('id') id: string) {
    const r = await this.svc.markExhaustedSeen(id);
    return r;
  }
  @Get('reports/:name') @Perm('reports', 'view') report(@Param('name') n: string, @Query('from') from: string, @Query('to') to: string) {
    return this.svc.report(n, from, to);
  }
}
