# 02 — Crear staging, migrar y provisionar identidades

Entrada: G0 completo; E01 corregido antes de permitir altas abiertas; repo con release candidato identificable. Salida: G2 firmado en el acta. Necesitas consola Neon/Vercel/DNS y terminal; las credenciales se cargan desde tu gestor.

## 1. Registrar y congelar el candidato

```bash
cd '/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo'
git status --short
git diff --check
git diff --stat
git rev-parse HEAD
```

Revisa y conserva los cambios locales. Al inicio existían correcciones sin commit; durante esta sesión se incorporaron hasta `04e66a2`. Verifica nuevamente estado/HEAD: documentación adicional puede seguir sin commit. Integra el diff revisado en una rama de validación y registra el commit final; no despliegues “7002a95” suponiendo que incluye esos cambios. Elige explícitamente archivos para el commit. Guarda logs/resultados fuera del repositorio y secretos fuera de Git.

## 2. Crear aislamiento verificable

1. Crea un proyecto Neon de staging vacío o una rama desde datos sintéticos/anónimos autorizados. Registra proyecto, branch, endpoint y región. Compara identificadores con producción; tener otro nombre de variable no prueba independencia.
2. Configura Neon Auth para ese entorno y copia su URL específica. Neon's branching puede copiar también usuarios/sesiones/configuración; no supongas que clonar producción produce una base inocua. Usa identidades de prueba y credenciales separadas. [Neon Auth y staging](https://neon.com/blog/handling-auth-in-a-staging-environment).
3. Crea un proyecto Vercel separado para staging, apuntado a ese release y a la raíz de la app (`Code/kitchen-cfo` si el Git conectado es el repo padre; `.` si conecta el repo de la app). Su deployment de producción puede representar staging sin tocar el proyecto del negocio.
4. Desactiva Cron Jobs en ese proyecto durante configuración. Vercel invoca crons en la URL de producción de cada proyecto; un Preview aislado no demuestra ejecución programada. Para ensayo de Preview puedes invocar manualmente la ruta, registrándolo como manual. [Vercel Cron](https://vercel.com/docs/cron-jobs).
5. Configura variables desde [staging.env.example](templates/staging.env.example). **No copies `.env.local.example` sin editar:** trae ambos bypass en true y Ollama local. Nunca uses `127.0.0.1:11434` como si fuese tu Mac desde Vercel.
6. Configura hostname HTTPS estable y URLs/callbacks/orígenes autorizados de Auth. Usa el hostname final para generar las sesiones de test.
7. Comprueba protección del deployment: webhooks y cron deben poder alcanzar sus rutas y seguir exigiendo sus propias credenciales. Si una pantalla de protección responde 200 HTML, no es un webhook procesado. Usa el mecanismo de acceso de tu plataforma y no desactives autenticación de la aplicación como atajo.

## 3. Migración: elegir el camino correcto

### A. Repetir el ensayo local sin tocar staging

```bash
scripts/validation/rehearse-migrations.sh
VALIDATION_PG_PORT=55439 RUN_BROWSER_VALIDATION=1 scripts/validation/rehearse-migrations.sh
```

Requiere PostgreSQL CLI e instalación local de Chromium. Parte del schema Prisma de `bf4f654`, carga filas sintéticas y aplica las dos migraciones corregidas. Esto **no prueba** que toda la historia de migraciones de una base nueva reconstruya el schema anterior.

### B. Inspeccionar staging antes de escribir

Carga `STAGING_DATABASE_URL` y `STAGING_DIRECT_URL` desde tu gestor, sin pegarlas en logs/documentos. Prisma CLI no carga automáticamente `.env.local` en todos estos comandos; pásalas explícitamente:

```bash
DATABASE_URL="$STAGING_DATABASE_URL" DIRECT_URL="$STAGING_DIRECT_URL" npx prisma migrate status
```

Consulta con el cliente PostgreSQL de staging `SELECT current_database(), current_user;` y la tabla `_prisma_migrations`, si existe. Registra `migration_name`, `checksum`, `finished_at`, `rolled_back_at`; no exportes credenciales. Compara con el proyecto/branch verificado en Neon.

**BD vacía:** ensaya primero toda la cadena `migrate deploy` en una base desechable nueva. Si falta schema que el proyecto creó históricamente mediante `db push`, prepara baseline revisado en lugar de asumir que las migraciones bastan.

**BD con schema anterior y migraciones registradas:** revisa las pendientes y sus checksums; aplica la ruta normal después de backup/restore.

**BD con las migraciones del 21/09 ya aplicadas o parcialmente fallidas:** detente y compara schema real, filas y historial. Las migraciones originales fueron corregidas localmente. Prepara migración correctiva basada en el estado observado. `migrate resolve` solo documenta una resolución comprobada; no ejecuta ni repara SQL. No cambies filas/checksums de `_prisma_migrations` para ocultar divergencias.

Referencia para investigar una incidencia de migración: documentación Prisma Migrate y `npx prisma migrate resolve --help` de la versión instalada. Registra el SQL exacto y el motivo de cualquier reparación antes de ejecutarla.

### C. Backup y restauración comprobada

```bash
umask 077
mkdir -p "$VALIDATION_EVIDENCE_DIR"
pg_dump --dbname="$STAGING_DIRECT_URL" --format=custom --no-owner \
  --file="$VALIDATION_EVIDENCE_DIR/staging-before.dump"
```

Restaura ese dump en **otra base vacía de recuperación** previamente identificada, con `pg_restore --no-owner --no-privileges --exit-on-error`. Registra conteos, checksums de snapshots y acceso a filas, no solo que exista un archivo. Neon Auth administra su schema: determina con documentación/permisos del proyecto qué incluye tu dump y utiliza también snapshot/branch de recuperación del proveedor para lo que no restaure el rol SQL. No declares Auth recuperable por haber restaurado solo `public`.

### D. Aplicar y comprobar

```bash
DATABASE_URL="$STAGING_DATABASE_URL" DIRECT_URL="$STAGING_DIRECT_URL" npx prisma migrate deploy
DATABASE_URL="$STAGING_DATABASE_URL" DIRECT_URL="$STAGING_DIRECT_URL" npx prisma migrate status
DATABASE_URL="$STAGING_DATABASE_URL" DIRECT_URL="$STAGING_DIRECT_URL" \
  npx prisma migrate diff --from-url "$STAGING_DIRECT_URL" \
  --to-schema-datamodel prisma/schema.prisma --exit-code
```

Estos flags corresponden a Prisma 6 del repo; si actualizas versión, revisa `--help`. Diff vacío es la salida requerida; no ejecutes `db push`, `migrate dev` ni `migrate reset` sobre staging con datos para hacer desaparecer drift.

Compara antes/después: Restaurant, configuración/flags, ModuleEntitlement, WeeklyReport (`metricsJson/actionsJson/snapshotJson`), ChefAction y sus estados. Nuevas columnas pueden añadirse/backfillearse, pero las originales conservan valores. Usa [queries](templates/verification.sql) como lectura y adapta conteos al inventario. Verifica también que filas de un restaurante no aparezcan en otro.

## 4. Cuentas y restaurantes

Crea identidades a través de Auth real y confirma sus IDs. Provisiona la tabla `User` puente y `UserRestaurant` usando un script Prisma de staging o Prisma Studio; no insertes contraseñas ni usuarios directamente en el schema administrado `neon_auth`.

| Identidad | Membresías previstas |
| --- | --- |
| operador interno | Administración comercial autorizada; acceso explícito A y B si necesita grants por contexto |
| owner-a | OWNER solo en A |
| chef-a | CHEF solo en A |
| owner-b | OWNER solo en B |
| usuario sin membresías | Ningún restaurante; prueba de alta sin elevación |

A y B deben ser **cadenas independientes** para la prueba hostil de aislamiento. Añade A1/A2 dentro de una misma cadena para probar catálogo compartido y ledger separado. Dos sucursales visibles para el mismo founder no sustituyen la prueba owner-a → datos B denegados.

Primero arregla E01; la ruta de alta actual concede FOUNDER_ADMIN. Después comprueba en base de datos cada membresía. Conserva owner/chef emails dirigidos exclusivamente a buzones controlados; teléfonos de WhatsApp vacíos mientras Twilio no esté dentro del ensayo.

## 5. Grants y estados explícitos

Desde una sesión interna autorizada selecciona el restaurante con `POST /api/user/restaurants/active` y confirma `GET /api/user/restaurants`. El grant usa el restaurante de sesión, no un ID en el body.

Petición actual:

```http
POST /api/admin/modules/FINANCIAL_CORE/grant
Content-Type: application/json

{"origin":"PILOT","reason":"Staging run <RUN_ID>; venue A"}
```

Repite solo para módulos del [grant plan](templates/grant-plan.csv). Evita fechas de expiración hasta haber probado su semántica; para pruebas específicas puedes usar `validFrom`, `validUntil` y `trialEndsAt` según el schema de la ruta. Comprueba grant **y** evento auditado, incluso si HTTP responde 201.

Pausa existente: `PATCH /api/admin/modules/[moduleId]/settings` con `{"enabled":false}`. Reanuda con true. Para suspensión, el servicio `suspendModuleEntitlement` existe pero no se ha verificado una ruta HTTP: usa un script Prisma/servicio de operación restringido al staging o implementa una ruta administrativa revisada. No inventes un endpoint `/suspend`. Para probar expiración, crea entitlement vencido explícito y registra valores.

Un flag técnico disponible no concede contratación. Mantén A/B sin grants para el caso no contratado y verifica que imports compartidos continúan conforme a la política.

## 6. Verificar runtime y capturar sesiones

1. Confirmar ambos bypass false en el deployment efectivo y redeploy si cambiaste variables.
2. Ventana privada sin sesión: la API protegida debe denegar; un 200 HTML de login no es éxito API.
3. Login real de cada identidad; comprobar membresías y privilegios. Registrar URL y release.
4. Capturar storageState siguiendo 03. No copies el archivo local de bypass ni las credenciales hardcoded de `e2e/setup/auth.setup.ts`.
5. Ejecutar `GET /api/health` como liveness; no demuestra migraciones, Auth, permisos ni entrega.

**Salida G2:** restore probado, historial migraciones reconciliado, schema sin drift, runtime sin bypass, identidades/grants verificados y cron todavía controlado. Guarda acta y evidencia antes de G3.
