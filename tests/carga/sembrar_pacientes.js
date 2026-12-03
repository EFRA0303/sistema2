import http from 'k6/http';
import { iniciarSesion, BASE } from './comun.js';
export const options = { vus: 1, iterations: 1 };
export function setup() { return iniciarSesion(); }
export default function (d) {
  const h = { headers: { Authorization: 'Bearer ' + d.token, 'Content-Type': 'application/json' } };
  let ok = 0;
  for (let i = 1; i <= 295; i++) {
    const body = { firstName: 'Paciente' + i, lastName: 'Prueba' + i, documentId: String(9000000 + i) + ' LP',
      birthDate: '1990-05-1' + (i % 9 + 1), gender: i % 2 ? 'F' : 'M', phone: '+5917' + String(1000000 + i), status: 'active' };
    const r = http.post(BASE + '/patients', JSON.stringify(body), h);
    if (r.status === 201) ok++; else if (i < 4) console.log(r.status, r.body.slice(0, 150));
  }
  console.log('pacientes creados: ' + ok);
}
