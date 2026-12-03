// Genera escenarios por escalones: cada nivel de usuarios dura 1 minuto y se mide por separado
export function escalones(niveles) {
  const scenarios = {}, thresholds = {};
  niveles.forEach((vus, i) => {
    scenarios['n' + vus] = { executor: 'constant-vus', vus, duration: '1m', startTime: (i * 70) + 's', tags: { nivel: String(vus) } };
    thresholds[`http_req_duration{nivel:${vus}}`] = ['p(95)<1000000'];   // solo para que k6 reporte cada nivel
    thresholds[`http_req_failed{nivel:${vus}}`]   = ['rate<=1'];
    thresholds[`http_reqs{nivel:${vus}}`]          = ['count>=0'];
  });
  return { scenarios, thresholds };
}
