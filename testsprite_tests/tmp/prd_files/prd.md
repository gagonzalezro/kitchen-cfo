# ProfitLens — Product Requirements Document

**Version**: 1.2 (post-Security Hardening)
**Última actualización**: 2026-03-28
**Estado del build**: Producción en https://kitchen-cfo.vercel.app

---

## 1. Visión del Producto

ProfitLens es un SaaS B2B que actúa como el CFO financiero de una cocina: toma datos reales de ventas (POS) y compras (facturas de proveedores), ejecuta un motor financiero determinístico, y entrega reportes semanales de food cost en dos versiones — una para el **dueño** (dinero, rentabilidad, alertas de negocio) y otra para el **chef** (operaciones, ingredientes, acciones concretas).

### Propuesta de valor central

> "Saber exactamente cuánto te está costando cada plato que vendes, cada semana, sin contratar un contador."

Los restaurantes independientes pierden entre 3-8 puntos de food cost por semana simplemente por falta de visibilidad. ProfitLens convierte datos brutos de POS y facturas en inteligencia accionable en menos de 60 segundos.

---

## 2. Problema

### Contexto del mercado
- El food cost objetivo promedio en restaurantes casuales es 28-32% sobre ventas.
- La mayoría de restaurantes independientes miden su food cost **una vez al mes** (o nunca), cuando ya es demasiado tarde para corregir.
- Las soluciones existentes (MarketMan, FoodStorm, xtraCHEF) requieren integraciones complejas, training prolongado, y costos de +$300 USD/mes.

### Pain points específicos del usuario
1. **Dueño**: no sabe si su food cost esta semana fue 28% o 38%. Se entera al final del mes cuando el daño ya está hecho.
2. **Chef**: recibe instrucciones vagas del dueño ("baja el costo"). No sabe qué ingrediente está fuera de control ni en qué receta.
3. **Ambos**: los reportes manuales en Excel tardan 4-6 horas y son propensos a errores.

---

## 3. Usuarios Objetivo

### Segmento primario: Restaurante independiente (1-5 locales)
- Facturación semanal: $5,000–$80,000 AUD
- Concepto: casual, fast-casual, o especialidad (mexicano, sushi, pizza, etc.)
- Integración POS: cualquier sistema que exporte JSON o CSV de ventas
- Integración proveedores: MarketMan o upload manual de facturas

### Roles de usuario
| Rol | Descripción | Acceso |
|-----|-------------|--------|
| `FOUNDER_ADMIN` | Dueño que configura el sistema | Todo |
| `OWNER` | Dueño/gestor que lee reportes | Reportes owner, settings, compras/ventas |
| `CHEF` | Jefe de cocina | Reporte chef, recetas, ingredientes |

### Anti-usuarios
- Cadenas de >20 locales (necesitan ERP, no SaaS ligero)
- Restaurantes sin POS digitalizado
- Food trucks sin ingredientes fijos

---

## 4. Funcionalidades del Producto

### 4.1 Ingesta de Datos

#### Upload de Ventas (POS)
- Formatos soportados: JSON (MarketMan POS format), CSV
- Validación: Zod schema con guards contra CSV injection
- Deduplicación: SHA-256 del archivo → `@@unique` en DB
- Procesamiento: bulk insert (3 queries) para evitar timeouts en Neon HTTP
- Filtrado automático: transacciones void (`Status !== ""`), ingresos negativos (promos/devoluciones)
- Límite: 10 MB por archivo

#### Upload de Compras (Facturas)
- Formatos: JSON (MarketMan invoice), XLSX, CSV
- Normalización de unidades: invoice unit (box, case, tray) → base unit (KG, L, EACH)
- Matching de ingredientes: motor fuzzy con 5 tiers de confianza
  - T1 Exact (score 1000)
  - T2 Ingrediente contiene nombre del item (500+)
  - T3 Nombre del item contiene ingrediente (200+)
  - T3b Compact match sin espacios (150+)
  - T4 Stem match (100+)
  - T5 Word overlap (40 + N×10)
- Clasificación de confianza: HIGH (≥900 o ≥260+gap≥80), MEDIUM (≥180+gap≥50), AMBIGUOUS (resto)
- Items ambiguos/sin match: guardados en `unmatchedLines` para revisión manual o reprocessing
- Invoice photo scan: Claude Vision → JSON estructurado → review UI → confirm upload
- Límite: 10 MB por archivo

#### Import de Recetas (MarketMan)
- Endpoint: `POST /api/import` — acepta JSON de MarketMan Item
- Mapeo automático: items → ingredientes → RecipeIngredient lines
- Recipe Interview Builder: wizard 3-pasos si no hay MarketMan disponible

### 4.2 Motor Financiero (Engine)

El motor es **puro y determinístico**: sin async, sin Prisma, sin LLM. Recibe un `EngineInput` y devuelve `WeeklyMetricsJSON`.

#### Selección de Modo (auto)
| Modo | Condición | Descripción |
|------|-----------|-------------|
| `FULL_VARIANCE` | Recipe coverage ≥ 80% | Análisis completo: PV, UV, prep loss, recipe drift |
| `RECIPE_LIGHT` | Coverage 40-79% | Price variance + usage drift (sin recipe drift) |
| `INGREDIENT_INTELLIGENCE` | Coverage < 40% | Solo purchase patterns y anomalías de precio |

#### Métricas Calculadas (WeeklyMetricsJSON)
- **Financieras**: `salesTotal`, `foodCostRealAud`, `foodCostRealPct`, `foodCostTheoreticalPct`, `varianceAud`, `variancePct`, `estimatedLeakAud`
- **Cobertura**: `salesDaysCount`, `purchaseCoverage`, `recipeCoverage`
- **DCI (Data Confidence Index)**: HIGH / MEDIUM / LOW
- **Detectors** (según modo):
  - `priceVarianceDetails[]` — cambios de precio por proveedor/ingrediente
  - `purchaseAnomalies[]` — volúmenes inusuales vs baseline histórico
  - `usageVarianceDetails[]` — consumo real vs predicción de receta (±15%)
  - `recipeDriftFlags[]` — recetas con desvío sistemático ≥3 semanas
  - `prepLossSignals[]` — pérdida en prep: (comprado × yield) vs consumo teórico
  - `varianceBreakdown` — descomposición PV/UV/unexplained real (no hardcoded)

#### Guardrails del Motor (G1-G7)
Validaciones defensivas que previenen outputs absurdos cuando los datos son parciales.

### 4.3 Generación de Reportes

#### Pipeline (POST /api/reports/generate)
1. Auth + tenant isolation (`requireTenantRestaurantId`)
2. Fetch + validate data del periodo (Prisma)
3. `calculateWeeklyMetrics(engineInput)` — puro, sin I/O
4. Persist `WeeklyReport` como DRAFT con `metricsJson` (inmutable)
5. Rate limit: cooldown 60s DB-backed (serverless-safe)
6. `generateNarrative(metrics, "owner")` + `generateNarrative(metrics, "chef")` — paralelo
7. Update status → GENERATED (o FAILED si falla LLM — métricas siempre persisten)
8. Optional: send email via Resend → status SENT

#### Narrativas (Dual Mode)
- **Modo determinístico** (`generateNarrative.deterministic.ts`): compose basado en insights derivados del `WeeklyMetricsJSON`. Sin dependencia de API externa.
- **Modo LLM** (`@anthropic-ai/sdk`, `claude-sonnet-4-5-20250929`): Claude recibe el JSON como string verbatim. Prohibido inventar números.
- **Router**: `NARRATIVE_MODE` env var selecciona el modo.

#### Fallo no-fatal
Si Claude API falla, el reporte con `metricsJson` se persiste con `status = FAILED`. Los datos financieros nunca se pierden.

### 4.4 Visualización de Reportes

#### Vista Dueño (`/reports/[id]`)
- KPIs: food cost real vs objetivo vs teórico, varianza en $ y %
- Tabla de ingredientes con mayor impacto financiero
- Panels de detectors: Price Variance, Purchase Anomaly, Variance Breakdown
- DCI badge con razones de confianza
- Engine mode indicator
- Narrativa dueño (markdown renderizado)
- Sección "Corrections" (DisputeLog)
- Feedback (rating 1-5 + comentario)
- Export PDF (browser print-to-PDF)

#### Vista Chef (`/chef/[id]`)
- Signals: Usage Drift, Recipe Drift, Price Variance relevante, Action Follow-Up
- Narrativa chef con acciones concretas
- Wins de la semana

#### Dashboard (`/admin`)
- FC% trend chart (AreaChart, últimas N semanas)
- Revenue vs Variance BarChart
- Reporte más reciente con link a detalle

### 4.5 Administración de Datos

#### Ingredientes (`/admin/ingredients`)
- CRUD completo
- Base unit: KG, G, L, ML, EACH
- Yield % por defecto
- Precio AP actualizado en cada batch de compras

#### Recetas (`/admin/recipes`)
- CRUD + Recipe Interview Builder (wizard 3-pasos)
- Sub-recetas anidadas (máximo 2 niveles)
- Mapeo a POS items con recipeFactor (para combos)

#### Ingredientes Packs (`IngredientPack`)
- Factor de conversión por pack/proveedor
- Precio por pack
- Yield override por pack

#### POS Items
- Mapeo código POS → receta(s)
- Precio de venta actual
- Costo teórico calculado

### 4.6 Multi-Tenant y Multi-Restaurant

- **Aislamiento**: cada API route llama `requireTenantRestaurantId()` — resuelve desde cookie HTTP-only
- **Cookie `pfl_active_restaurant`**: HTTP-only, 30 días. Protegida contra tampering (verificación DB)
- **Branches**: `Restaurant.parentId` self-reference. Máximo 2 niveles: brand → branch
- **RestaurantSwitcher**: dropdown en topbar con grupos brand/branch. Switch llama `POST /api/user/restaurants/active` → `router.refresh()`
- **Crear restaurant/branch**: desde UI sin salir del dashboard

### 4.7 Automatización

#### Cron Semanal
- `GET /api/cron/weekly-reports` — genera reportes para todos los restaurantes con datos
- Schedule: domingo 8pm UTC (configurado en `vercel.json`)
- Protegido con `CRON_SECRET` via `crypto.timingSafeEqual`

#### Email (Resend)
- Owner report email + Chef report email
- Templates HTML con `escapeHtml()` en todo contenido dinámico
- 3x retry con backoff
- Inicialización lazy (evita error en build-time)
- Status del reporte: `SENT`

### 4.8 Onboarding

- `/admin/onboarding` — 3 pasos: Upload invoices → Enter sales → Generate report
- Auto-detecta completitud de cada paso
- Redirige automáticamente al dashboard en home `/`

### 4.9 Settings

- Nombre, concepto, target FC%, emails dueño/chef
- CalibrationHistory: audit log de cambios a target/yield con razón
- Auto-log de cambios a `foodCostTargetPct`

---

## 5. Arquitectura Técnica

### Stack

| Capa | Tecnología |
|------|-----------|
| Framework | Next.js 16 (App Router, Turbopack) + TypeScript |
| Base de datos | PostgreSQL en Neon (serverless) |
| ORM | Prisma 6 con adapter `@prisma/adapter-neon@6` |
| Auth | Neon Auth (`@neondatabase/auth`) — schema externo `neon_auth` |
| Validación | Zod v4 |
| Aritmética financiera | `decimal.js` (nunca `number` para dinero) |
| LLM | `@anthropic-ai/sdk` — `claude-sonnet-4-5-20250929` |
| Email | Resend (inicialización lazy) |
| Gráficas | Recharts (AreaChart, BarChart) |
| UI | shadcn/ui + Tailwind CSS |
| Logging | `createRouteLogger` — JSON structured (Vercel Runtime Logs) |
| Deploy | Vercel (https://kitchen-cfo.vercel.app) |

### Reglas de Aritmética
- **Todo cálculo monetario usa `decimal.js`**. Prohibido usar `number` para dinero.
- Precios almacenados como `Decimal` en Prisma.

### Reglas del Motor
- `calculateWeeklyMetrics` es **pura**: sin async, sin Prisma, sin LLM.
- `WeeklyReport.metricsJson` es **inmutable** una vez escrito.
- Claude solo puede referenciar valores presentes en `WeeklyMetricsJSON`. Prohibido inventar números.

### Reglas de Seguridad
- `Neon Auth` schema es externo — nunca en Prisma, nunca migrado.
- Tenant isolation obligatorio en cada API route.
- Error details de Prisma no llegan al cliente.

---

## 6. Modelo de Datos (Resumen)

```
Restaurant (multi-tenant root, soporta branches via parentId)
├── User ← UserRestaurant (roles: FOUNDER_ADMIN, OWNER, CHEF)
├── Supplier
├── Ingredient
│   ├── IngredientPack (factor de conversión por proveedor)
│   └── PurchaseLine
├── Recipe
│   ├── RecipeIngredient
│   ├── RecipeSubRecipe (sub-recetas anidadas)
│   └── PosItemRecipe
├── PosItem → SalesLine
├── SalesBatch → SalesLine → SalesLineRecipe
├── PurchaseBatch → PurchaseLine
└── WeeklyReport
    ├── metricsJson (WeeklyMetricsJSON — inmutable)
    ├── narrativeOwner / narrativeChef (Claude output)
    ├── DisputeLog (correcciones field-level)
    └── ReportFeedback (rating + comentario)
CalibrationHistory (audit log de cambios a target/yield)
```

---

## 7. Seguridad

| Categoría | Implementación |
|-----------|---------------|
| XSS | `escapeHtml()` en todo HTML server-rendered (PDF, emails) |
| Timing attacks | `crypto.timingSafeEqual` para CRON_SECRET |
| File upload | Límite 10 MB antes de `arrayBuffer()` |
| CSV injection | Guard regex `/^[=+\-@]/` en item_name |
| XLSX injection | `cellFormula: false, cellHTML: false` en parse |
| Security headers | X-Frame-Options, X-Content-Type-Options, HSTS (2y), Permissions-Policy, Referrer-Policy |
| Tenant isolation | `requireTenantRestaurantId()` en cada route + defense-in-depth en queries |
| Error leakage | Prisma errors no se propagan al cliente |
| Rate limiting | 60s cooldown DB-backed en `/api/reports/generate`; 5 scans/min en `/api/purchases/scan` |
| Input validation | Max lengths en comentarios (2000) y disputes (500) |
| Production logs | Sin logs verbosos por item — solo aggregados |

---

## 8. API Surface

### Reportes
| Endpoint | Método | Descripción |
|----------|--------|-------------|
| `/api/reports/generate` | POST | Ejecuta pipeline completo (rate-limited 60s) |
| `/api/reports/[id]/pdf` | GET | HTML printable para export PDF |
| `/api/report-feedback` | POST | Rating + comentario |
| `/api/disputes` | GET/POST | DisputeLog field-level |
| `/api/calibrations` | GET/POST | CalibrationHistory audit log |
| `/api/cron/weekly-reports` | GET | Cron job semanal (CRON_SECRET requerido) |

### Ventas
| Endpoint | Método | Descripción |
|----------|--------|-------------|
| `/api/sales/upload` | POST | Upload POS JSON/CSV (dedup por hash) |
| `/api/sales/[id]` | DELETE | Eliminar batch (protegido si reporte SENT) |

### Compras
| Endpoint | Método | Descripción |
|----------|--------|-------------|
| `/api/purchases/upload` | POST | Upload factura (dedup por hash, normalize, match) |
| `/api/purchases/scan` | POST | Claude Vision → JSON de factura (rate-limited 5/min) |
| `/api/purchases/[id]` | DELETE | Eliminar batch |
| `/api/purchases/[id]/reprocess` | POST | Re-run matcher+normalizer en unmatched items |

### Maestros
| Endpoint | Método | Descripción |
|----------|--------|-------------|
| `/api/ingredients` | GET/POST | CRUD ingredientes |
| `/api/ingredients/[id]` | GET/PUT/DELETE | Ingrediente individual |
| `/api/recipes` | GET/POST | CRUD recetas |
| `/api/recipes/[id]` | GET/PUT/DELETE | Receta individual |
| `/api/import` | POST | Import MarketMan Items (recetas) |
| `/api/restaurant` | GET/PUT | Settings del restaurante |
| `/api/restaurants` | POST | Crear restaurant o branch |

### Auth y Multi-Tenant
| Endpoint | Método | Descripción |
|----------|--------|-------------|
| `/api/user/restaurants` | GET | Lista restaurants + active ID |
| `/api/user/restaurants/active` | POST | Cambiar restaurant activo (set cookie) |

---

## 9. Motor de Insights (Detectors)

Todos los detectors son funciones puras que reciben `WeeklyMetricsJSON` + datos históricos y devuelven arrays de señales.

| Detector | Modo | Threshold | Salida |
|----------|------|-----------|--------|
| `detectPriceVariance` | Todos | configurable | `PriceVarianceDetail[]` por proveedor |
| `detectPurchaseAnomalies` | Todos | ±30% vs baseline | `PurchaseAnomaly[]` |
| `detectUsageDrift` | RECIPE_LIGHT + | ±15% vs receta | `UsageVarianceDetail[]` |
| `detectRecipeDrift` | RECIPE_LIGHT + | 3+ semanas sistemático | `RecipeDriftFlag[]` (sugerencia de recalibración) |
| `detectPrepLoss` | FULL_VARIANCE | >5% pérdida | `PrepLossSignal[]` |

### Data Confidence Index (DCI)
| Nivel | Condición |
|-------|-----------|
| HIGH | salesDaysCount ≥ 7 AND purchaseCoverage ≥ 90% |
| MEDIUM | salesDaysCount ≥ 5 AND purchaseCoverage ≥ 70% |
| LOW | salesDaysCount < 5 OR purchaseCoverage < 70% |

El DCI condiciona el tono de la narrativa: en LOW/MEDIUM, Claude (y el generador determinístico) califican cada afirmación con nivel de confianza.

---

## 10. Estado Actual (Sesión 149)

### Gates de Fase

| Fase | Descripción | Estado |
|------|-------------|--------|
| 1 | Schema + Prisma + Neon setup | ✅ CERRADO |
| 2 | Engine financiero básico (food cost) | ✅ CERRADO |
| 3 | Tests (163 → 233 tests) | ✅ CERRADO |
| 4 | Pipeline end-to-end con datos reales | ✅ PARCIAL |
| 5 | Narrativas LLM (Claude) | ✅ PARCIAL (blocker: API key) |
| 6 | UI de reportes | ✅ PARCIAL |
| 7 | Email delivery | ✅ PARCIAL (blocker: dominio Resend) |

### Blockers Externos (requieren acción del usuario)

| Blocker | Impacto | Acción |
|---------|---------|--------|
| Anthropic API key en producción | Narrativas usan modo determinístico | Agregar `ANTHROPIC_API_KEY` en Vercel env |
| Resend domain verification | Emails no se envían en prod | Verificar dominio en Resend dashboard |
| Recipe compositions de MarketMan | Recipe coverage 37.4% (target 87%+) | Exportar ~7 recetas key como mmitem JSON e importar vía `/admin/import` |

### Métricas Reales (datos de prueba "Fonda Mexican")
- Sales total: $5,318.40 AUD (1 semana, 264 líneas)
- Food cost real: 6.49% (datos parciales — solo 2 ingredientes con compras)
- Food cost teórico: 17.39% (recipe coverage parcial)
- DCI: LOW (1/7 días de ventas, cobertura 18%)
- Build: `npm run build` PASS — 33+ routes, 0 TypeScript errors
- Tests: `npm test` PASS — 233/233

---

## 11. Roadmap (Post-Pilot)

### V1.3 — Integración directa
- API polling de MarketMan (compras automáticas sin upload manual)
- Webhook de POS (ventas en tiempo real, no batch)
- Notificaciones push en app cuando food cost supera threshold

### V2.0 — Escala
- Onboarding self-serve con trial gratuito
- Billing (Stripe) integrado en la plataforma
- Dashboard multi-location (consolidado brand)
- Benchmarking anónimo entre conceptos similares

### V2.1 — IA Avanzada
- Predicción de food cost semana siguiente (ML)
- Recomendaciones de precio de menú basadas en costo actual
- Detección de fraude interno (compras atípicas por proveedor)
- Chat con el reporte ("¿por qué subió mi food cost esta semana?")

---

## 12. Definiciones Clave

| Término | Definición |
|---------|-----------|
| **Food Cost %** | (Costo de insumos / Ventas netas) × 100 |
| **AP (As-Purchased)** | Cantidad tal como se recibe del proveedor (con merma incluida) |
| **EP (Edible Portion)** | Cantidad utilizable después de preparación |
| **Yield %** | EP / AP × 100 — cuánto aprovechas de lo que compras |
| **DCI** | Data Confidence Index — calidad estadística del reporte |
| **PV (Price Variance)** | Variación de food cost explicada por cambio en precios de proveedores |
| **UV (Usage Variance)** | Variación explicada por diferencia en cantidades usadas vs receta |
| **Recipe Coverage** | % de ventas donde existe receta mapeada al POS item |
| **Purchase Coverage** | % de ingredientes con al menos una compra en el período |
| **Theoretical FC%** | Food cost calculado usando recetas × precios actuales × unidades vendidas |
| **Real FC%** | Food cost calculado usando compras reales del período |
