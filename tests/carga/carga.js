import { iniciarSesion, usuarioTipico } from './comun.js';

// PRUEBA DE CARGA: cantidad esperada de usuarios concurrentes en el spa (10)
export const options = {
  stages: [
    { duration: '30s', target: 10 },   // subida gradual
    { duration: '3m',  target: 10 },   // carga esperada sostenida
    { duration: '30s', target: 0 },    // bajada
  ],
  thresholds: {
    http_req_failed:   ['rate<0.01'],  // menos de 1 % de errores
    http_req_duration: ['p(95)<800'],  // 95 % de respuestas en menos de 800 ms
  },
};
export function setup() { return iniciarSesion(); }
export default function (data) { usuarioTipico(data); }
