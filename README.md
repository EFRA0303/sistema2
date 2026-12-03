# SPA-nuevo · Sistema web de Gestión Integral de Pacientes

> Sistema de gestión del spa. Corre en los puertos web 3100, API 3101, Adminer 8081 y PostgreSQL 5442.

## Novedades

- **Login rediseñado** (portada con efectos, tarjeta de acceso, mostrar/ocultar contraseña).
- **Empresa y login** (menú Administración): el administrador cambia nombre, subtítulo, eslogan, textos del login, descripción, logo, portada y fondo del panel. Las imágenes (JPG/PNG/WEBP) se convierten a **WEBP** al guardar y se ven al instante en el login y el menú. Incluye vista previa en vivo.
- Nuevo permiso **«Empresa y apariencia del login»** en la matriz de roles (por defecto: Administrador y Gerente).

Sistema centrado en el **paciente**: cada módulo (citas, tratamientos, inventario, ventas, usuarios) existe para apoyar el seguimiento clínico-estético del paciente dentro del SPA.

**Stack:** NestJS 10 · TypeORM 0.3 · PostgreSQL 16 · Next.js 14 (App Router) · Docker Compose

## Arranque rápido (Docker)

```bash
docker compose up --build
```

| Servicio | URL |
|---|---|
| Aplicación web | http://localhost:3100 |
| API REST | http://localhost:3101/api (health: `/api/health`) |
| Visor de BD (Adminer) | http://localhost:8081 |
| PostgreSQL | `localhost:5442` |

La primera vez, el API crea el esquema desde las entidades y, si la base está vacía, carga **roles, usuarios y datos de ejemplo** (pacientes, tratamientos, paquetes, inventario con lotes, citas, notas de venta…).

Para detener: `docker compose down` · Para borrar también los datos: `docker compose down -v`.

## Credenciales de prueba

### Aplicación web (http://localhost:3100)

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | `admin@spa.test` | `Admin123*` |
| Recepcionista | `recepcion@spa.test` | `Recepcion123*` |
| Fisioterapeuta (Carla Mendoza) | `fisio1@spa.test` | `Fisio123*` |
| Fisioterapeuta (Andrés Rojas) | `fisio2@spa.test` | `Fisio123*` |
| Recepcionista (2.ª, permisos distintos: solo reservas) | `recepcion2@spa.test` | `Recepcion123*` |
| Paciente (portal) | `paciente@spa.test` | `Paciente123*` |

### Base de datos PostgreSQL

| Dato | Valor |
|---|---|
| Host | `localhost` (desde Docker: `db`) |
| Puerto | `5442` (desde Docker: `5432`) |
| Base de datos | `spa_db` |
| Usuario | `spa` |
| Contraseña | `spa_dev_password` |

En Adminer (http://localhost:8081): Sistema = *PostgreSQL*, Servidor = `db`, y los datos de arriba.

> ⚠️ Son credenciales **solo para pruebas**. Antes de publicar en un servidor: cambie `DB_PASSWORD` y `JWT_SECRET` (copie `.env.example` a `.env`), ponga `SEED_ON_START=false` y `DB_SYNC=false`, y elimine/cambie los usuarios de prueba.

## Qué probar (guía rápida por rol)

1. **Recepcionista** → *Pacientes* → *Nuevo paciente* → abrir su expediente → *Tratamientos* → *Nueva compra* (paquete + promoción + anticipo): crea los tratamientos, la nota de venta y el pago. Luego *Citas* → agendar (el sistema rechaza traslapes del mismo fisioterapeuta).
2. **Fisioterapeuta** (`fisio1`) → expediente → *Sesiones* → *Registrar sesión*: consume 1 sesión del paquete, queda el fisioterapeuta responsable, y los productos usados se descuentan del inventario (lote que vence primero). También: *Valoraciones* (comparar), *Medidas y evolución* (gráfico, IMC automático), *Fotografías* (antes/durante/después y comparación).
3. **Contabilidad** → *Notas de venta* → cobrar saldos, imprimir comprobante, *Reportes → Ingresos*. Solo lectura de pacientes.
4. **Gerente / Administrador** → *Alertas*, *Dashboard*, *Reportes* (exportan CSV), *Usuarios y roles* (matriz de permisos editable), *Auditoría*.
5. **Auxiliar** → registra medidas, sesiones y entradas de inventario; no ve datos financieros (el dashboard los oculta).

Los datos de ejemplo ya disparan **todas las alertas** (paciente sin asistir, inasistencia, paquete por vencer, sesiones agotadas, inventario bajo, producto vencido / por vencer, consentimientos pendientes, valoraciones por actualizar, paciente sin próxima cita).

## Módulos

| Núcleo del paciente | Apoyo |
|---|---|
| Expediente único (datos, contactos de emergencia, historial clínico, alergias, medicamentos, contraindicaciones) | Citas (calendario semanal, reprogramar, cancelar, confirmar, asistencia) |
| Valoraciones inicial/periódica + comparación | Catálogo: servicios, paquetes, promociones |
| Medidas corporales + gráficos + IMC | Fisioterapeutas: especialidades, agenda, historial de atenciones |
| Fotografías antes/durante/después + comparación | Productos e inventario: lotes, vencimientos, stock mínimo, descuento automático por sesión |
| Consentimientos informados y documentos | Notas de venta: anticipos, pagos parciales, saldos (sin facturación fiscal) |
| Tratamientos adquiridos (activo / en progreso / suspendido / finalizado) y progreso | Usuarios, roles y permisos granulares (ver, crear, editar, eliminar, autorizar) |
| Sesiones con trazabilidad del fisioterapeuta | Auditoría completa con historial de cambios (valor anterior → nuevo) |

Más detalle del modelo de datos, reglas de negocio y permisos en [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md).

## Desarrollo sin Docker (opcional)

Necesita Node 22 y un PostgreSQL local con la base `spa_db` (usuario `spa`).

```bash
# API
cd backend && npm install && npm run start:dev        # http://localhost:3001/api
# Web
cd frontend && npm install && npm run dev              # http://localhost:3000
```

Variables del API: `DB_HOST DB_PORT DB_USER DB_PASSWORD DB_NAME DB_SYNC JWT_SECRET SEED_ON_START UPLOAD_DIR CORS_ORIGIN`. La web usa `NEXT_PUBLIC_API_URL` (por defecto `http://localhost:3001/api`).

## Pruebas automáticas de integración

Con el API levantado y la base recién sembrada:

```bash
node tests/smoke.mjs   # ~100 verificaciones: login, permisos por rol, sesiones+inventario, pagos, citas, auditoría, archivos…
```

La prueba crea datos; para repetirla limpie la base con `docker compose down -v && docker compose up -d`.

## Seguridad implementada

- JWT con verificación del usuario en **cada petición** (desactivar un usuario o cambiar su rol surte efecto inmediato).
- Permisos por módulo y acción en cada endpoint (`403` si no corresponde); contraseñas con bcrypt.
- Fotos y documentos clínicos **no son públicos**: se descargan con el token del usuario; solo JPG/PNG/WEBP/PDF, máx. 15 MB.
- Auditoría de inicios/cierres de sesión, intentos fallidos, creaciones, modificaciones con diff, eliminaciones y consultas de expediente. Las contraseñas nunca se registran.
- Pacientes, tratamientos y productos usan *borrado lógico*.

## Pendientes recomendados antes de producción

- Migraciones de TypeORM en lugar de `synchronize` (`DB_SYNC=false`).
- HTTPS / reverse proxy y respaldos de la base y del volumen `uploads`.
- Validación por DTO (`class-validator`) en los endpoints CRUD genéricos y límite de intentos de login.
- Firma digital del consentimiento (hoy se marca como firmado y puede adjuntarse el documento escaneado).

## Recuperación de contraseña (¿Olvidaste tu contraseña?)

1. En el login, **¿Olvidaste tu contraseña?** → se escribe el correo o nombre de usuario.
2. El sistema envía un **código de 6 dígitos** al correo registrado (vence en 10 min, máx. 5 intentos, 3 códigos cada 15 min, 60 s entre envíos).
3. Con el código correcto recibe un **JWT de recuperación** (10 min, firmado con otra clave, no sirve como sesión) y define la nueva contraseña (un solo uso).

**Pruebas con Mailpit:** todos los correos que envía el sistema llegan a la bandeja de pruebas http://localhost:8026 (no salen a internet).
En producción configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE` y `SMTP_FROM` (ver `.env.example`).


## Base de datos en español
Tablas y columnas están en español (ver `docs/NOMBRES_BD.md`); la API y la pantalla no cambian. Las bases existentes se migran solas al iniciar.
