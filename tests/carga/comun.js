import http from 'k6/http';
import { check, sleep } from 'k6';

export const BASE = __ENV.BASE || 'http://localhost:3101/api';

// Inicia sesión una sola vez por prueba (evita sobrecargar el login con bcrypt)
export function iniciarSesion() {
  const r = http.post(`${BASE}/auth/login`,
    JSON.stringify({ identifier: 'admin@spa.test', password: 'Admin123*' }),
    { headers: { 'Content-Type': 'application/json' } });
  check(r, { 'login correcto': (x) => x.status === 201 });
  return { token: r.json('accessToken') };
}

const RUTAS = ['/patients', '/appointments', '/products', '/treatments',
               '/dashboard', '/alerts', '/reports/income'];

// Lo que hace un usuario: recorre los módulos principales leyendo cada pantalla
export function usuarioTipico(data) {
  const params = { headers: { Authorization: `Bearer ${data.token}` } };
  for (const ruta of RUTAS) {
    const res = http.get(`${BASE}${ruta}`, params, { tags: { ruta } });
    check(res, { 'respuesta 200': (x) => x.status === 200 });
    sleep(1);
  }
}
