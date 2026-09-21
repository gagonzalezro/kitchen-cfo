# Fixtures sintéticas de dos semanas

Datos ficticios, sin datos de clientes. Ventas CSV con cabeceras del parser actual y factura JSON compatible con `PurchaseInvoiceJsonSchema`. **No son facturas PDF ni evidencia OCR.** `generate-week-*.json` mantiene envío desactivado.

| Archivo | Uso |
| --- | --- |
| sales-week-1.csv / sales-week-2.csv | Importación POS: 7 días, 150 platos, 3000 AUD por semana |
| invoice-week-1.json | 15 kg a 22 AUD/kg =330 AUD |
| invoice-week-2.json | 15 kg a 20 AUD/kg =300 AUD |
| generate-week-1.json / generate-week-2.json | Payloads existentes de generación, fechas coherentes |
| expected.json | Oráculo aritmético independiente y límites de lo que fija |

Requieren catálogo `Validation Chicken`, KG, yield100, receta 0.1 kg por plato y mapping del POS `VAL-CHICKEN`. Sigue 03 para prepararlo; no asumir que un nombre parecido produce match correcto. Comprueba Price/ReceiveQuantity y normalización después de importar.

**Fechas y causalidad:** estas semanas son históricas. Completar una acción hoy y seleccionar esas compras debe fallar la validación temporal de una atribución causal nueva. Para tests de precio reproducibles necesitas un fixture confiable de acción ejecutada entre las dos semanas (seed de staging aislado con esa fecha/evidencia, explícitamente sintético) o un reloj de servidor inyectable dentro del entorno de test. Cambiar solo el reloj del navegador no modifica el servidor. El seed histórico no demuestra que una persona ejecutó la acción entonces.

Para el recorrido real del piloto, usa sus semanas reales en orden y espera al periodo posterior. Si sustituyes fechas, cambia consistentemente CSV, Doc.Date, payloads de generación y expectativas. El cron selecciona su propia semana previa: no acepta estos payloads como override de fecha.

**Resultados:** 330/3000=11% y 300/3000=10% son ratios de compras/ventas, no una afirmación de coste de mercancía consumida ni ahorro neto. El ejemplo 30 AUD de precio exige E03 y evidencia. El legacy conserva beneficio null. No fija DCI, varianza teórica, recoverable ni número de acciones; dependen de catálogo, mappings, cobertura y motor.

**Replay:** vuelve a subir el archivo idéntico y comprueba conteos. Cambiar un byte cambia hash; repetir la misma factura con otro serializado prueba dedupe comercial, no hash. Mantén invoiceRef estable para esa prueba y espera revisión/rechazo después de E04.
