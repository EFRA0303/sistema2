# Arquitectura y modelo de datos

## Capas

```
Next.js (web, :3100)  ──HTTP/JSON + JWT──▶  NestJS (API, :3101/api)  ──TypeORM──▶  PostgreSQL (:5442 host / 5432 Docker)
                                                  └── volumen /app/uploads (fotos y documentos)
```

- **Backend** (`backend/src`): `entities.ts` (todas las entidades), `common/` (guards de permisos, auditoría, filtro de errores SQL, fábrica CRUD), `auth/`, `domain/` (controladores y servicios: pacientes, sesiones, inventario, ventas, alertas, reportes, seed).
- **Fábrica CRUD** (`common/crud.ts`): cada recurso se declara con módulo de permisos, búsqueda, filtros, rango de fechas y un hook `prepare` para reglas de negocio; las operaciones especiales (compra, registrar sesión, cobrar, reprogramar…) son rutas adicionales con transacciones.
- **Frontend** (`frontend/src`): `components/CrudTable.tsx` (tabla + formulario genérico), `components/patient/*` (pestañas del expediente), páginas en `app/(app)/*`. El menú y los botones se ocultan según los permisos del usuario.

## Mapa de módulos y permisos

Módulos de permiso: `dashboard, patients, files, consents, assessments, measurements, patient-treatments, sessions, appointments, catalog, physiotherapists, inventory, sales, users, audit, reports` × acciones `view, create, edit, delete, authorize`.

| Rol | Resumen de permisos |
|---|---|
| Administrador | Todo (rol protegido: no se puede modificar) |
| Gerente | Todo, excepto eliminar usuarios; auditoría solo lectura |
| Recepcionista | Pacientes, consentimientos, citas, compras de tratamientos y notas de venta (crear/editar); ve catálogo y fisioterapeutas |
| Fisioterapeuta | Valoraciones, medidas, fotos, sesiones; edita pacientes; ve citas, catálogo e inventario |
| Auxiliar | Ve pacientes; registra medidas, fotos, sesiones y entradas de inventario |
| Contabilidad | Notas de venta y cobros (incluye autorizar anulaciones) y reportes; solo lectura de pacientes |

`authorize` se usa para anular notas de venta y revocar consentimientos. Anular una sesión (devuelve la sesión al paquete y repone inventario) requiere `sessions:delete`.

## Entidades y reglas de negocio

| Entidad (tabla) | Claves | Regla de negocio |
|---|---|---|
| `Patient` (patients) | PK uuid; `code` único PAC-000001 | Código autogenerado y no editable; borrado lógico; estados activo / en seguimiento / inactivo / de alta |
| `EmergencyContact` | FK patient | Varios por paciente |
| `MedicalRecord` | FK patient (1:1) | Un solo historial clínico por paciente (upsert); alergias visibles en la cabecera del expediente |
| `InformedConsent` | FK patient, treatment? | Nace *pendiente*; se marca *firmado* (con fecha) o *revocado* (requiere `authorize`); los pendientes generan alerta |
| `PatientFile` | FK patient | `kind` foto/documento; fotos con etapa antes/durante/después y zona; descarga solo autenticada |
| `Assessment` | FK patient, physiotherapist? | Primera = *inicial*, siguientes = *periódicas*; `nextReviewDate`; alerta si pasan 60 días o vence la revisión |
| `BodyMeasurement` | FK patient | IMC calculado (reutiliza la talla previa); medidas extra en JSON configurable |
| `Treatment` | — | Precio por sesión, duración, sesiones recomendadas, indicaciones y contraindicaciones |
| `TreatmentPackage` | — | Lista de (tratamiento, sesiones), precio total y vigencia en días |
| `Promotion` | — | Descuento % con vigencia; solo se aplica si está activa y vigente |
| `PatientTreatment` | FK patient, treatment, package?, promotion? | Sesiones totales/usadas; estado activo → en progreso → finalizado (automático); suspendible; vence según vigencia |
| `Appointment` | FK patient, physiotherapist, treatment? | Sin traslape por fisioterapeuta; fin = inicio + duración; estados programada / confirmada / asistió / no asistió / cancelada; cuenta reprogramaciones |
| `Session` | FK patient, patientTreatment?, treatment, **physiotherapist** | Fisioterapeuta obligatorio (trazabilidad); consume 1 sesión del tratamiento; rechaza si están agotadas o suspendido; marca la cita como asistida; todo en una transacción |
| `Product` / `ProductBatch` / `StockMovement` | batch FK product (único producto+lote) | Stock = suma de lotes; salidas por FEFO y nunca de lotes vencidos; entradas/salidas/ajustes quedan en el historial |
| `SessionProduct` | FK session, product, batch | Productos usados en la sesión; anular la sesión repone el stock |
| `SaleNote` / `Payment` | FK patient / saleNote | Comprobante interno NV-000001; total = subtotal − descuento; pagado/saldo/estado se recalculan en cada pago; no admite sobrepago; anticipo / parcial / total |
| `User` / `Role` | FK role | Permisos por rol en JSON; un usuario inactivo pierde el acceso de inmediato |
| `Company` (company) | fila única | Identidad del negocio y textos/imágenes del login; imágenes guardadas como WEBP en `uploads/company`; `GET /company/public` y `GET /company/asset/:kind` son públicos (los usa el login), el resto requiere `company:view/edit` |
| `AuditLog` | — | Acción, usuario, módulo, registro, IP y detalle (diff antes/después) |

## Alertas (calculadas en tiempo real, `GET /api/alerts`)

Paciente sin asistir (>30 días con tratamiento vigente) · inasistencia reciente · paciente sin próxima cita · paquete por vencer (15 días) o vencido · sesiones agotadas · consentimiento pendiente · valoración por actualizar · inventario bajo · producto vencido · producto por vencer (30 días).

## Endpoints principales

`POST /auth/login` · `GET /patients/:id/expediente` · `PUT /patients/:id/medical-record` · `POST /patient-treatments/purchase` · `POST /sessions` · `DELETE /sessions/:id` · `PATCH /appointments/:id/{status|reschedule}` · `POST /inventory/movements` · `POST /sales` · `POST /sales/:id/payments` · `PATCH /sales/:id/cancel` · `POST /patient-files/upload` · `GET /patient-files/:id/download` · `GET /dashboard` · `GET /alerts` · `GET /reports/:name` · y CRUD con `?search= &page= &limit= &from= &to=` en cada recurso.
