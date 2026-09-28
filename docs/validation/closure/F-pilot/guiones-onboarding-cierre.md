# F-pilot — Guiones breves de onboarding y entrevista de cierre

**Agente:** F-pilot-operations · **Fecha (UTC):** 2026-09-28
**Estado:** PREPARADOS, NO ENVIADOS. No contactar, no invitar, no enviar mensajes.
Sólo usar tras aprobación de inicio de Gus (`checklist-entrada-gus.md` §6) y tras
levantar el bloqueo FINAL-STATUS §8. Textos al cliente en Australian English;
acotaciones al operador en español entre [corchetes].
**Base:** `templates/pilot-brief-en-AU.md` (16 líneas) + `05-pilot.md` §Preguntas.

---

## Guion 1 — Onboarding (15–20 min, con owner + chef si es posible)

> **[Antes: tener checklist §1–§4 cerrada, brief firmado, canal seguro acordado.]**
>
> "Thanks for joining this supervised pilot. Over two weekly cycles we will use your
> agreed sales, purchase and recipe data to prepare a weekly decision brief. The brief
> explains the available financial evidence, highlights missing data, and suggests
> practical actions for your team — at most three, only if the evidence supports them.
>
> [Reviewer] will check each brief before it is sent to [authorised recipients]. Your
> team records whether actions were completed. A completed action does not establish
> that it saved money. Any estimated price benefit will include its verified baseline,
> supporting invoice evidence and limitations — otherwise it stays unavailable.
>
> Please send [agreed files and dates] through [agreed secure channel]. We record
> onboarding effort, corrections, delivery problems and which decisions the brief helped
> you make. We review the first cycle together on [date].
>
> Access and data handling: [named users, scope, storage, retention and deletion].
> Incident contact: [name/channel]. We pause automated delivery if we find any error
> affecting financial figures, access, or duplicate processing.
>
> Participation does not imply agreement to any future subscription or price. There is
> no charge [agreed terms, or no charge]. At the end we will discuss whether the service
> was useful and any proposed ongoing price and scope — only if you want that discussion.
>
> Confirmed by owner: [name/date] | Confirmed by operator: [name/date]"
>
> [Operador: medir minutos por paso en el acta; anotar bloqueos, incluido trabajo que
> haces POR el cliente; nombrar responsable financiero + chef operativo; registrar
> baseline (tiempo de consolidación semanal, incidencias stock/waste conocidas,
> cobertura, trabajo manual actual) sin convertir sospechas en dólares confirmados.]

**Cierre de onboarding (2 min):**
> "To confirm: the problem we are testing is [problem]. The modules included are
> [explicit modules]. The first review is on [date] with [reviewer]. If anything looks
> wrong in the brief, tell us before it goes to [recipients] — we fix first, send second."

---

## Guion 2 — Revisión del primer ciclo (20–30 min, owner + revisor)

> "Let's reconcile week one together: [7 days / units / sales AUD] against your sources,
> and [kg / purchase AUD] against your invoices. These gaps are missing data, not findings:
> [DCI + gaps in plain words]. These figures are unavailable, not zero: [nulls + WoW note].
>
> We corrected [n corrections: field, before→after, cause] before sending. Nothing was
> sent before this review.
>
> The actions we propose are [1–3 with owner + date each]. If only one is supported, we
> keep one. Which of these would you actually execute, and what follow-up do you need to
> know whether it worked?"

[Operador: verificar que el owner explica cada número sin ayuda (criterio C3); anotar
`recommendations_understood/accepted`; no prometer ahorro; registrar decisión.]

---

## Guion 3 — Entrevista de cierre (15 min, fin del ciclo 2; preguntas literales de 05-pilot)

1. "What decision did you change because of this brief? Would you have made it without it?"
2. "What data or action was not credible, and why?"
3. "What manual work did you avoid, and roughly how much time?"
4. "What follow-up do you need to know whether the action worked?"
5. "Would you keep using this service?"
6. "If there were a concrete proposal at a stated price and scope, would you accept it
   at that price and scope?"

[Operador: transcribir respuesta real + objeciones en `wtp_response`/`wtp_objections`;
interés ≠ pago; NO presentar 500 AUD/mes como precio ni como oferta; si Gus no aprobó
propuesta comercial, la pregunta 6 se formula en condicional hipotético y se registra
así. Cerrar con `next_step` + firmas del acta.]
