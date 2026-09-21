# Verificación de este paquete documental

Realizada el 21/09/2026. No es una nueva ejecución del producto en staging.

- Facturas sintéticas W1/W2: parseadas con `PurchaseInvoiceJsonSchema` actual.
- Ventas CSV W1/W2: parseadas con `SalesCsvSchema` actual.
- Cantidades/días: 150 unidades y siete días por semana.
- Totales: ventas 3000 AUD por semana; precios por cantidad recibida concilian los totales de compra usando `decimal.js`.
- JSON: sintaxis comprobada.
- Markdown: enlaces locales comprobados.
- Matriz: 62 casos propuestos, todos `NOT_RUN`; las filas “all modules” requieren evidencia individual para cada módulo, no un único resultado agregado.
- Issues: nueve problemas de implementación precargados a partir de inspección de código, con verificación real todavía pendiente.
- Plantillas TypeScript: ejemplos de configuración/smoke que debes copiar y completar; no se ejecutaron contra staging ni constituyen la suite completa.
- No se ejecutaron migraciones remotas, envíos, OCR real, cron remoto ni piloto para producir este paquete.
- No se repitió build/lint/suite de aplicación por una entrega documental. Sus resultados previos se conservan en `previous-validation.md` con el alcance original.

`MANIFEST.sha256` permite comprobar integridad de los archivos del paquete. Desde la carpeta extraída: `shasum -a 256 -c MANIFEST.sha256`.
