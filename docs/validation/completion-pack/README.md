# ProfitLens — manual para cerrar validación y comenzar el piloto

Preparado para Gus, 21 septiembre 2026. Uso: ejecutar personalmente o entregar a un agente junto con el repositorio. Este paquete documenta trabajo pendiente; sus plantillas y pruebas propuestas **no son funcionalidades implementadas ni evidencia de staging**.

## Empieza aquí

1. Lee [01 — Trabajo de ingeniería](01-engineering.md). Cierra primero autorización de grants, pausa de Bookings y fiabilidad de entrega; después completa atribución por precio. Son bloqueos comprobados en código, no tareas de configuración.
2. Completa [inventario del entorno](templates/environment-inventory.md) y sigue [02 — Staging y migraciones](02-staging.md). Puedes preparar cuentas y entorno mientras avanzas con ingeniería, con automatizaciones desactivadas.
3. Sigue [03 — Recorrido y Playwright](03-e2e.md), usando [fixtures](fixtures/README.md) y [matriz de pruebas](templates/test-matrix.csv).
4. Ejecuta [04 — Proveedores y recuperación](04-providers.md) con buzones y facturas autorizados.
5. Completa [05 — Piloto supervisado](05-pilot.md). La firma de salida está en [acta de validación](templates/signoff.md).
6. Si usarás Codex u otro agente, entrega [06 — Prompts de ejecución](06-agent-handoff.md) por fase. Cada prompt exige resultados comprobables y marca lo que sigue pendiente.

**Ubicación de trabajo:** `/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo`. Todos los comandos del paquete parten de esa carpeta, salvo indicación expresa. No ejecutes comandos de migración desde el directorio padre.

## Qué tienes y qué falta

| Categoría | Estado al preparar este manual |
| --- | --- |
| Código local revisado | HEAD `04e66a2` al cierre documental; correcciones anteriores incorporadas en commits durante esta sesión |
| Evidencia anterior | 506 tests, lint/build; migraciones locales; dos casos de navegador con bypass y uno de concurrencia con PostgreSQL |
| Producción/staging | No inspeccionado ni desplegado por este paquete |
| Price-change persistido | Pendiente; la función pura no completa el flujo |
| Identidades y permisos reales | Pendiente; los tests anteriores no prueban Neon Auth |
| Email/OCR/cron reales | Pendiente; aparecieron defectos adicionales descritos en 01 y 04 |
| Piloto | Sin comenzar |

El [registro anterior](reference/previous-validation.md) conserva lo realizado entonces. Este manual añade hallazgos nuevos: alta de restaurantes concede `FOUNDER_ADMIN`, Bookings pausado conserva `canWrite`, auditoría de grants es best-effort y entrega tiene huecos de error/reintento. What-if recibió un guard FINANCIAL_CORE en `cca0189`; resta validarlo en staging. Por tanto, el resultado anterior sobre la ruta de grants **no garantiza** que el usuario que llega a ella sea administración comercial autorizada.

## Secuencia y condiciones de salida

| Gate | Responsable | Termina cuando |
| --- | --- | --- |
| G0 — alcance | Gus | Inventario y decisiones marcadas, release identificada y ningún secreto compartido en documentos |
| G1 — ingeniería | Desarrollador + revisor | Casos P0/P1 de 01 pasan; contratos y migraciones revisados; el flujo de precio persiste evidencia o permanece explícitamente deshabilitado |
| G2 — staging | Operador | Entorno/BD/Auth independientes, restauración probada, migraciones sin drift, membresías y grants auditados |
| G3 — E2E | QA/desarrollador | Matriz completa con sesiones reales; flujo importación→evaluación; cero P0/P1 abiertos |
| G4 — proveedores | Operador | Recepción, envío, OCR, reintentos, pausa y replay comprobados con IDs y conteos |
| G5 — piloto | Gus + owner | Primer restaurante autorizado, revisión de briefs y protocolo de incidentes activos |
| G6 — expansión | Gus | Dos ciclos semanales completos y repetibles por local, sin fallos críticos; criterio propuesto de operación, no requisito ya aceptado |

Si quieres completar **todos** los puntos pedidos, G1 incluye price-change de extremo a extremo. Un piloto limitado a observaciones con beneficio `null` es una alternativa de alcance que deberías registrar expresamente; no cuenta como haber terminado price-change.

## Qué debes aportar

- Acceso al repositorio, Vercel, Neon, DNS y Resend; API OCR si se usa Anthropic, o endpoint Ollama accesible desde staging.
- Identificadores del proyecto/branch de staging; cinco identidades de prueba y dos restaurantes independientes, más un par de sucursales si hay catálogo compartido.
- Dominio de envío y recepción de prueba, buzones controlados y 3–5 facturas reales autorizadas. Las facturas JSON sintéticas incluidas no prueban OCR.
- Restaurante piloto, owner/chef revisores, destinatarios y horario acordados.
- Secretos en gestor de contraseñas o variables de entorno. Los archivos de evidencia guardan referencias, nunca claves ni cookies.

## Cómo registrar avance

Estados permitidos: `NOT_RUN`, `PASS`, `FAIL`, `BLOCKED`. Un test omitido, un mock o una respuesta HTTP 200 sin comprobar efectos no es PASS. Cada resultado incluye SHA, entorno, fecha, procedimiento, resultado esperado/real y artefacto. Usa [evidence-register.csv](templates/evidence-register.csv), [issues.csv](templates/issues.csv) y [decision-log.md](templates/decision-log.md).

Este paquete contiene documentación, datos sintéticos y plantillas. No ejecuta despliegues, envíos, altas comerciales ni modificaciones remotas por sí mismo.
