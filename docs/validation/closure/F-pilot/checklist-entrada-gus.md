# F-pilot — Checklist de entrada (campos que debe completar Gus)

**Agente:** F-pilot-operations · **Fecha (UTC):** 2026-09-28
**Estado:** TODO PENDIENTE. Sin estos campos firmados no existe piloto.
No contactar ni invitar restaurantes hasta §6 firmado.

## 1. Restaurante y responsable

- [ ] Venue piloto (nombre + ID futuro): ___________________________
- [ ] Owner (nombre + contacto + canal): ___________________________
- [ ] Chef operativo (nombre + contacto): ___________________________
- [ ] Responsable financiero del local: ___________________________
- [ ] Revisor de briefs pre-envío: ___________________________

## 2. Alcance del piloto

- [ ] Problema a probar (una frase): ___________________________
- [ ] Módulos concedidos (explícitos, p. ej. FINANCIAL_CORE + …): ___________________________
- [ ] Términos comerciales (o "sin cargo"; 500 AUD/mes es hipótesis, no oferta): ___________
- [ ] Fechas de los 2 ciclos + revisión ciclo 1 + cierre: ___________________________

## 3. Datos autorizados

- [ ] Archivos fuente + recetas/mapping + formatos reales: ___________________________
- [ ] Permiso de uso/acceso (quién / fecha / alcance): ___________________________
- [ ] Política de retención y borrado: ___________________________
- [ ] Canal seguro de entrega de archivos: ___________________________
- [ ] Baseline operativo (tiempo consolidación, incidencias, cobertura, trabajo manual): ___

## 4. Destinatarios y entrega

- [ ] Destinatarios autorizados + horario: ___________________________
- [ ] Buzones controlados (ownerEmail / chefEmail de prueba): ___________________________
- [ ] Contacto de incidentes (nombre/canal): ___________________________

## 5. Puerta técnica (la confirma el integrador, la pide Gus)

- [ ] Desbloqueo FINAL-STATUS §8.1–§8.7 evidenciado por SHA/entorno/artefacto
- [ ] SHA + deployment ID del build piloto congelado: ___________________________
- [ ] `environment-inventory.md` G0 firmado (32 campos) + secretos por gestor

## 6. Aprobación de inicio (firma de Gus)

- [ ] "Apruebo iniciar el piloto supervisado con el venue, alcance, datos, destinatarios
      y fechas arriba indicados, sobre el build indicado, tras el desbloqueo técnico."
- Gus (nombre / fecha / firma): ___________________________
- Operador (nombre / fecha): ___________________________
