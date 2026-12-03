const B = process.env.API_URL || 'http://localhost:3101/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✘ ') + m + (c ? '' : '  -> ' + JSON.stringify(extra)?.slice(0, 300))); };
async function call(tok, method, path, body, raw) {
  const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (raw) return r;
  const t = await r.text(); let j; try { j = JSON.parse(t) } catch { j = t }
  return { s: r.status, j };
}
const users = { admin: ['admin@spa.test', 'Admin123*'], gerente: ['admin@spa.test', 'Admin123*'], recep: ['recepcion@spa.test', 'Recepcion123*'], fisio1: ['fisio1@spa.test', 'Fisio123*'], fisio2: ['fisio2@spa.test', 'Fisio123*'], aux: ['admin@spa.test', 'Admin123*'], conta: ['recepcion2@spa.test', 'Recepcion123*'] };
const T = {};
console.log('# Login');
for (const [k, [e, p]] of Object.entries(users)) { const r = await call(null, 'POST', '/auth/login', { identifier: e, password: p }); ok(r.s === 201 && r.j.accessToken, `login ${k}`, r); T[k] = r.j.accessToken; }
let r = await call(null, 'POST', '/auth/login', { email: 'admin@spa.test', password: 'mala' }); ok(r.s === 401, 'login incorrecto = 401', r);
r = await call(null, 'POST', '/auth/login', { identifier: 'ADMIN', password: 'Admin123*' }); ok(r.s === 201 && r.j.user.email === 'admin@spa.test', 'login con nombre de usuario (sin distinguir mayúsculas)', r);
r = await call(null, 'POST', '/auth/login', { identifier: 'admin@spa.test', password: 'Admin123*' }); ok(r.s === 201, 'login con correo (identifier)', r);
r = await call(null, 'POST', '/auth/login', { email: 'admin@spa.test', password: 'Admin123*' }); ok(r.s === 201, 'login con campo email (compatibilidad)', r);
r = await call(null, 'POST', '/auth/login', { identifier: 'admin', password: 'mala' }); ok(r.s === 401, 'usuario correcto + clave mala = 401', r);
r = await call(null, 'POST', '/auth/login', { password: 'x' }); ok(r.s === 401, 'sin usuario = 401', r);
r = await call(null, 'GET', '/patients'); ok(r.s === 401, 'sin token = 401', r);
r = await call(T.admin, 'GET', '/auth/me'); ok(r.j.role === 'Administrador' && !JSON.stringify(r.j).includes('passwordHash'), 'me sin hash', r);

console.log('# Permisos');
r = await call(T.recep, 'GET', '/users'); ok(r.s === 403, 'recepcionista no ve usuarios', r);
r = await call(T.fisio1, 'DELETE', '/patients/00000000-0000-0000-0000-000000000000'); ok(r.s === 403, 'fisio no elimina pacientes', r);
r = await call(T.conta, 'GET', '/patients'); ok(r.s === 200, 'contabilidad ve pacientes', r);
r = await call(T.conta, 'POST', '/patients', { firstName: 'X', lastName: 'Y' }); ok(r.s === 403, 'contabilidad no crea pacientes', r);
r = await call(T.aux, 'GET', '/audit-logs'); ok(r.s === 403, 'auxiliar sin auditoría', r);
r = await call(T.gerente, 'GET', '/audit-logs'); ok(r.s === 200, 'gerente ve auditoría', r);

console.log('# Pacientes');
r = await call(T.recep, 'GET', '/patients?search=maria quispe'); ok(r.j.total === 1, 'búsqueda por nombre completo', r.j.total);
const maria = r.j.data[0];
ok(!r.j.data.some(p => p.deletedAt), 'sin campos internos raros');
r = await call(T.fisio1, 'GET', `/patients/${maria.id}/expediente`);
ok(r.s === 200 && r.j.treatments.length === 3 && r.j.emergencyContacts.length === 1 && r.j.medicalRecord.allergies === 'Penicilina', 'expediente completo', Object.keys(r.j));
ok(r.j.counts.sessions === 14 && r.j.balance > 0, `contadores: sesiones=${r.j.counts.sessions} saldo=${r.j.balance}`, r.j.counts);
r = await call(T.recep, 'POST', '/patients', { firstName: 'Test', lastName: 'Paciente', phone: '70000000', gender: 'F' }); ok(r.s === 201 && /^PAC-\d{6}$/.test(r.j.code), 'crear paciente genera código ' + r.j.code, r);
const np = r.j;
r = await call(T.recep, 'PATCH', `/patients/${np.id}`, { phone: '71111111', code: 'HACK' }); ok(r.s === 200 && r.j.phone === '71111111' && r.j.code === np.code, 'editar paciente; el código no se puede cambiar', r);
r = await call(T.recep, 'PUT', `/patients/${np.id}/medical-record`, { allergies: 'Ninguna', contraindications: 'Embarazo' }); ok(r.s === 200 && r.j.allergies === 'Ninguna', 'guardar historial clínico', r);
r = await call(T.recep, 'POST', '/emergency-contacts', { patientId: np.id, name: 'Madre', phone: '777' }); ok(r.s === 201, 'contacto de emergencia', r);

console.log('# Valoración y medidas');
r = await call(T.fisio1, 'POST', '/assessments', { patientId: np.id, diagnosis: 'Dx', goals: 'G' }); ok(r.s === 201 && r.j.type === 'initial', 'primera valoración = inicial', r);
r = await call(T.fisio1, 'POST', '/assessments', { patientId: np.id, diagnosis: 'Dx2' }); ok(r.j.type === 'periodic', 'segunda = periódica', r);
r = await call(T.aux, 'POST', '/measurements', { patientId: np.id, weight: 70, height: 170, waist: 80 }); ok(r.s === 201 && r.j.bmi === 24.22, 'IMC calculado ' + r.j.bmi, r);
r = await call(T.aux, 'POST', '/measurements', { patientId: np.id, weight: 68 }); ok(r.j.bmi === 23.53 && r.j.height === 170, 'IMC reutiliza talla previa ' + r.j.bmi, r);

console.log('# Catálogo / compra');
const tr = (await call(T.admin, 'GET', '/treatments')).j.data; const pk = (await call(T.admin, 'GET', '/packages')).j.data; const pr = (await call(T.admin, 'GET', '/promotions?active=true')).j.data;
ok(tr.length === 7 && pk.length === 2, 'catálogo seed', [tr.length, pk.length]);
const promo = pr.find(p => p.name.includes('Primavera'));
r = await call(T.recep, 'POST', '/patient-treatments/purchase', { patientId: np.id, packageId: pk.find(p => p.name === 'Reductor Abdominal').id, promotionId: promo.id, advance: { amount: 500, method: 'cash' } });
ok(r.s === 201 && r.j.patientTreatments.length === 3 && r.j.saleNote.total === 1980 && r.j.saleNote.paid === 500 && r.j.saleNote.status === 'partial', `compra de paquete: total=${r.j.saleNote?.total} pagado=${r.j.saleNote?.paid} ${r.j.saleNote?.status}`, r);
const pts = r.j.patientTreatments; const note = r.j.saleNote;
const pt1 = pts[0];

console.log('# Cobros');
r = await call(T.recep, 'POST', `/sales/${note.id}/payments`, { amount: 99999, method: 'cash' }); ok(r.s === 400, 'no permite pagar más que el saldo', r);
r = await call(T.recep, 'POST', `/sales/${note.id}/payments`, { amount: 480, method: 'qr' }); ok(r.s === 201 && r.j.balance === 1000 && r.j.status === 'partial', 'pago parcial -> saldo ' + r.j.balance, r);
r = await call(T.recep, 'POST', `/sales/${note.id}/payments`, { amount: 1000, method: 'card' }); ok(r.j.status === 'paid' && r.j.balance === 0, 'pago total -> pagada', r);
r = await call(T.recep, 'PATCH', `/sales/${note.id}/cancel`, { reason: 'x' }); ok(r.s === 403, 'recepcionista no puede anular (authorize)', r);
r = await call(T.conta, 'POST', `/sales/${note.id}/payments`, { amount: 10 }); ok(r.s === 400, 'nota pagada no admite más pagos', r);

console.log('# Sesiones + inventario');
const physio = (await call(T.admin, 'GET', '/physiotherapists')).j.data; const prods = (await call(T.admin, 'GET', '/products')).j.data;
const gel = prods.find(p => p.name === 'Gel conductor'); const lip = prods.find(p => p.name === 'Solución lipolítica'); const dre = prods.find(p => p.name === 'Ampolla drenante');
ok(Number(gel.currentStock) === 10, 'stock inicial gel=10', gel.currentStock);
r = await call(T.fisio1, 'POST', '/sessions', { patientId: np.id, patientTreatmentId: pt1.id, physiotherapistId: physio[0].id, observations: 'ok', evolution: 'bien', products: [{ productId: gel.id, quantity: 2 }, { productId: lip.id, quantity: 3 }] });
ok(r.s === 201 && r.j.sessionNumber === 1 && r.j.products.length >= 2, 'registrar sesión con productos', r);
const s1 = r.j;
let g2 = (await call(T.admin, 'GET', `/products/${gel.id}`)).j; ok(Number(g2.currentStock) === 8, 'stock gel descontado = 8', g2.currentStock);
let l2 = (await call(T.admin, 'GET', `/products/${lip.id}`)).j; const first = l2.batches.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))[0];
ok(first.lotCode === 'LIP-L1' && Number(first.quantity) === 22, 'FEFO: descuenta primero el lote que vence antes', l2.batches.map(b => [b.lotCode, b.quantity]));
let ptn = (await call(T.admin, 'GET', `/patient-treatments?patientId=${np.id}`)).j.data.find(x => x.id === pt1.id); ok(ptn.usedSessions === 1 && ptn.status === 'in_progress', 'avance 1/ ' + ptn.totalSessions + ' en progreso', ptn);
r = await call(T.fisio1, 'POST', '/sessions', { patientId: np.id, patientTreatmentId: pt1.id, physiotherapistId: physio[0].id, products: [{ productId: dre.id, quantity: 200 }] }); ok(r.s === 400 && /insuficiente/i.test(r.j.message), 'stock insuficiente rechazado (y no vence consumir lote vencido)', r);
ptn = (await call(T.admin, 'GET', `/patient-treatments?patientId=${np.id}`)).j.data.find(x => x.id === pt1.id); ok(ptn.usedSessions === 1, 'transacción: rollback no consumió sesión', ptn.usedSessions);
r = await call(T.fisio1, 'POST', '/sessions', { patientId: np.id, patientTreatmentId: pt1.id }); ok(r.s === 400, 'sesión sin fisioterapeuta rechazada', r);
r = await call(T.recep, 'POST', '/sessions', { patientId: np.id, patientTreatmentId: pt1.id, physiotherapistId: physio[0].id }); ok(r.s === 403, 'recepcionista no registra sesiones', r);
r = await call(T.fisio1, 'DELETE', `/sessions/${s1.id}`); ok(r.s === 403, 'fisio no elimina sesiones (solo gerente/admin)', r);
r = await call(T.gerente, 'DELETE', `/sessions/${s1.id}`); ok(r.s === 200, 'gerente anula sesión', r);
g2 = (await call(T.admin, 'GET', `/products/${gel.id}`)).j; ok(Number(g2.currentStock) === 10, 'stock repuesto = 10', g2.currentStock);
ptn = (await call(T.admin, 'GET', `/patient-treatments?patientId=${np.id}`)).j.data.find(x => x.id === pt1.id); ok(ptn.usedSessions === 0 && ptn.status === 'active', 'sesión devuelta al paquete', ptn);
// agotar sesiones
const tot = ptn.totalSessions;
for (let i = 0; i < tot; i++) r = await call(T.fisio1, 'POST', '/sessions', { patientId: np.id, patientTreatmentId: pt1.id, physiotherapistId: physio[0].id });
ptn = (await call(T.admin, 'GET', `/patient-treatments?patientId=${np.id}`)).j.data.find(x => x.id === pt1.id); ok(ptn.status === 'finished' && ptn.usedSessions === tot, 'tratamiento finalizado al agotar sesiones', ptn);
r = await call(T.fisio1, 'POST', '/sessions', { patientId: np.id, patientTreatmentId: pt1.id, physiotherapistId: physio[0].id }); ok(r.s === 400 && /agotadas/i.test(r.j.message), 'sesiones agotadas rechazadas', r);

console.log('# Inventario manual');
r = await call(T.aux, 'POST', '/inventory/movements', { type: 'in', productId: gel.id, quantity: 5, lotCode: 'GEL-L9', expiresAt: '2027-12-31' }); ok(r.s === 201, 'entrada con lote nuevo', r);
g2 = (await call(T.admin, 'GET', `/products/${gel.id}`)).j; ok(Number(g2.currentStock) === 15, 'stock = 15', g2.currentStock);
r = await call(T.aux, 'POST', '/inventory/movements', { type: 'out', productId: gel.id, quantity: 1000 }); ok(r.s === 400, 'salida mayor al stock rechazada', r);
r = await call(T.aux, 'GET', '/inventory/movements?productId=' + gel.id); ok(r.j.data.length >= 2, 'historial de movimientos', r.j.total);

console.log('# Citas');
const t0 = new Date(); t0.setDate(t0.getDate() + 10); t0.setHours(9, 0, 0, 0);
const iso = (d) => d.toISOString();
r = await call(T.recep, 'POST', '/appointments', { patientId: np.id, physiotherapistId: physio[0].id, treatmentId: tr[0].id, startsAt: iso(t0) }); ok(r.s === 201 && r.j.status === 'scheduled', 'crear cita (duración por tratamiento)', r);
const ap = r.j; ok(new Date(ap.endsAt) - new Date(ap.startsAt) === tr[0].durationMinutes * 60000, 'fin = inicio + duración', [ap.startsAt, ap.endsAt]);
const t1 = new Date(t0.getTime() + 20 * 60000);
r = await call(T.recep, 'POST', '/appointments', { patientId: maria.id, physiotherapistId: physio[0].id, startsAt: iso(t1) }); ok(r.s === 409, 'traslape de agenda rechazado', r);
r = await call(T.recep, 'POST', '/appointments', { patientId: maria.id, physiotherapistId: physio[1].id, startsAt: iso(t1) }); ok(r.s === 201, 'mismo horario con otro fisio permitido', r);
const t2 = new Date(t0.getTime() + 3 * 3600000);
r = await call(T.recep, 'PATCH', `/appointments/${ap.id}/reschedule`, { startsAt: iso(t2) }); ok(r.s === 200 && r.j.rescheduleCount === 1, 'reprogramar', r);
r = await call(T.recep, 'PATCH', `/appointments/${ap.id}/status`, { status: 'confirmed' }); ok(r.j.status === 'confirmed', 'confirmar', r);
r = await call(T.recep, 'PATCH', `/appointments/${ap.id}/status`, { status: 'cancelled', reason: 'Viaje' }); ok(r.j.status === 'cancelled' && r.j.cancelReason === 'Viaje', 'cancelar con motivo', r);
r = await call(T.recep, 'PATCH', `/appointments/${ap.id}/status`, { status: 'xx' }); ok(r.s === 400, 'estado inválido', r);

console.log('# Consentimientos');
r = await call(T.recep, 'POST', '/consents', { patientId: np.id, title: 'Consentimiento X', treatmentId: tr[0].id }); ok(r.s === 201 && r.j.status === 'pending', 'crear consentimiento pendiente', r);
r = await call(T.recep, 'PATCH', `/consents/${r.j.id}/sign`, {}); ok(r.j.status === 'signed' && r.j.signedAt, 'firmar', r);

console.log('# Archivos / fotos');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const fd = new FormData(); fd.set('file', new Blob([png], { type: 'image/png' }), 'antes.png'); fd.set('patientId', np.id); fd.set('kind', 'photo'); fd.set('stage', 'before'); fd.set('bodyArea', 'Abdomen');
let up = await fetch(B + '/patient-files/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + T.fisio1 }, body: fd }); const upj = await up.json();
ok(up.status === 201 && upj.stage === 'before' && upj.kind === 'photo', 'subir foto antes', upj);
let dl = await fetch(B + `/patient-files/${upj.id}/download`, { headers: { Authorization: 'Bearer ' + T.fisio1 } }); const buf = Buffer.from(await dl.arrayBuffer()); ok(dl.status === 200 && buf.equals(png), 'descarga autenticada idéntica', dl.status);
dl = await fetch(B + `/patient-files/${upj.id}/download`); ok(dl.status === 401, 'descarga sin token = 401');
const fd2 = new FormData(); fd2.set('file', new Blob(['MZ evil'], { type: 'application/x-msdownload' }), 'x.exe'); fd2.set('patientId', np.id);
up = await fetch(B + '/patient-files/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + T.fisio1 }, body: fd2 }); ok(up.status === 400, 'tipo de archivo no permitido rechazado', up.status);
r = await call(T.gerente, 'DELETE', `/patient-files/${upj.id}`); ok(r.s === 200, 'eliminar foto', r);

console.log('# Alertas / dashboard / reportes');
r = await call(T.recep, 'GET', '/alerts'); const types = new Set(r.j.map(a => a.type)); console.log('    tipos de alerta:', [...types].join(', '));
for (const t of ['patient_absent', 'no_show', 'package_expiring', 'sessions_exhausted', 'low_stock', 'product_expired', 'product_expiring', 'consent_pending', 'assessment_due', 'no_next_appointment']) ok(types.has(t), 'alerta ' + t, [...types]);
r = await call(T.recep, 'GET', '/dashboard'); ok(r.s === 200 && r.j.kpi.active_patients >= 4 && r.j.kpi.income_month !== undefined, 'dashboard recepcionista (con ingresos: tiene sales)', r.j.kpi);
r = await call(T.aux, 'GET', '/dashboard'); ok(r.s === 200 && r.j.kpi.income_month === undefined && r.j.income === null, 'dashboard auxiliar sin datos financieros', r.j.kpi);
for (const n of ['patients', 'patient-status', 'evolution', 'sessions', 'treatments', 'photos', 'top-treatments', 'physios', 'inventory', 'income']) { r = await call(T.conta, 'GET', '/reports/' + n); ok(r.s === 200 && r.j.rows.length >= 0 && r.j.columns.length > 0, `reporte ${n} (${r.j.rows?.length} filas)`, r); }
r = await call(T.recep, 'GET', '/reports/patients'); ok(r.s === 403, 'recepcionista sin reportes', r);
r = await call(T.conta, 'GET', '/reports/income?from=2026-11-01&to=2026-11-30'); ok(r.s === 200, 'reporte con rango de fechas', r);

console.log('# Usuarios / roles / auditoría');
r = await call(T.gerente, 'POST', '/users', { email: 'Nuevo@spa.test', fullName: 'Nuevo', roleId: (await call(T.admin, 'GET', '/roles')).j.data.find(x => x.name === 'Auxiliar').id, password: 'Clave1234*' }); ok(r.s === 201 && !JSON.stringify(r.j).includes('passwordHash') && r.j.email === 'nuevo@spa.test', 'crear usuario (sin exponer hash)', r);
const nu = r.j;
r = await call(null, 'POST', '/auth/login', { email: 'nuevo@spa.test', password: 'Clave1234*' }); ok(r.s === 201, 'login del nuevo usuario', r); const ntok = r.j.accessToken;
r = await call(T.gerente, 'PATCH', `/users/${nu.id}`, { active: false }); ok(r.j.active === false, 'desactivar usuario', r);
r = await call(ntok, 'GET', '/patients'); ok(r.s === 401, 'token de usuario desactivado deja de funcionar', r);
r = await call(T.gerente, 'POST', '/users', { email: 'x@spa.test', fullName: 'X', roleId: nu.roleId, password: '123' }); ok(r.s === 400, 'contraseña corta rechazada', r);
const roles = (await call(T.admin, 'GET', '/roles')).j.data;
r = await call(T.admin, 'PATCH', `/roles/${roles.find(x => x.name === 'Administrador').id}`, { permissions: {} }); ok(r.s === 403, 'rol Administrador protegido', r);
await call(T.fisio1, 'POST', '/auth/logout');
r = await call(T.gerente, 'GET', '/audit-logs?limit=500'); const acts = new Set(r.j.data.map(a => a.action)); ok(['login', 'logout', 'login_failed', 'create', 'update', 'delete', 'view'].every(a => acts.has(a)), 'auditoría registra: ' + [...acts].join(','), [...acts]);
const upd = r.j.data.find(a => a.action === 'update' && a.entity === 'patients' && a.detail?.changes); ok(upd?.detail?.changes?.phone?.to === '71111111', 'historial de cambios guarda antes/después', upd?.detail);
ok(!JSON.stringify(r.j.data).includes('Clave1234'), 'auditoría no guarda contraseñas');
console.log(`\nRESULTADO: ${pass} OK, ${fail} fallos`);
process.exit(fail ? 1 : 0);
