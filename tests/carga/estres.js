import { iniciarSesion, usuarioTipico } from './comun.js';
import { escalones } from './niveles.js';

// PRUEBA DE ESTRÉS: se incrementa la cantidad de usuarios hasta superar la capacidad esperada
const { scenarios, thresholds } = escalones([50, 100, 200, 300, 400]);
export const options = { scenarios, thresholds };
export function setup() { return iniciarSesion(); }
export default function (data) { usuarioTipico(data); }
