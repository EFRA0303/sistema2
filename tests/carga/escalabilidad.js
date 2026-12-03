import { iniciarSesion, usuarioTipico } from './comun.js';
import { escalones } from './niveles.js';

// PRUEBA DE ESCALABILIDAD: se duplica la carga y se comprueba si los tiempos siguen siendo aceptables
const { scenarios, thresholds } = escalones([10, 20, 40, 80]);
export const options = { scenarios, thresholds };
export function setup() { return iniciarSesion(); }
export default function (data) { usuarioTipico(data); }
