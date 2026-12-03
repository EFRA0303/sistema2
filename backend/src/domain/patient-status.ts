/**
 * Estado del paciente.
 *  · Manuales: «paused» (fisioterapeuta, recepción o administrador) y «blocked» (solo administrador).
 *  · Automáticos (los calcula el sistema): «in_treatment» (tiene sesiones pendientes o una cita futura),
 *    «inactive» (más de 6 meses sin asistir y sin cita futura) y «active» (registrado, sin tratamiento vigente).
 *  · Un paciente en pausa vuelve solo a «in_treatment» cuando se le programa una cita nueva.
 */
export const PATIENT_STATES = ['active', 'in_treatment', 'paused', 'inactive', 'blocked'];

/** CTE `t` con el estado automático (`nuevo`) de cada paciente; `$1` opcional filtra un solo paciente */
export const AUTO_STATUS_CTE = (one: boolean) => `WITH x AS (SELECT p.id, p.estado, p.estado_desde,
    GREATEST(p."createdAt",
      (SELECT MAX(s.fecha_sesion) FROM sesiones s WHERE s.paciente_id = p.id),
      (SELECT MAX(c.inicio) FROM citas c WHERE c.paciente_id = p.id AND c.estado = 'attended'),
      (SELECT MAX(t."createdAt") FROM tratamientos_paciente t WHERE t.paciente_id = p.id AND t.estado <> 'cancelled')) AS last,
    EXISTS (SELECT 1 FROM citas c WHERE c.paciente_id = p.id AND c.estado IN ('scheduled','confirmed') AND c.inicio > now()) AS future,
    EXISTS (SELECT 1 FROM citas c WHERE c.paciente_id = p.id AND c.estado IN ('scheduled','confirmed') AND c.inicio > now() AND c."createdAt" > COALESCE(p.estado_desde, '-infinity'::timestamptz)) AS future_new,
    EXISTS (SELECT 1 FROM tratamientos_paciente t WHERE t.paciente_id = p.id AND t.estado NOT IN ('finished','suspended','cancelled') AND t.sesiones_usadas < t.sesiones_totales) AS remaining
  FROM pacientes p WHERE p."deletedAt" IS NULL ${one ? 'AND p.id = $1' : ''}),
  t AS (SELECT id, estado, future_new, CASE WHEN future THEN 'in_treatment' WHEN last < now() - interval '6 months' THEN 'inactive' WHEN remaining THEN 'in_treatment' ELSE 'active' END AS nuevo FROM x)`;
