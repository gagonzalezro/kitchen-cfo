# Changelog

## [Unreleased]

## [0.2.0] - 2026-12-15

- feat(bookings): add restaurant-scoped schema models for booking settings, guests, capacity slots, reservations, and reservation status events; expose the public Bookings API prefix through middleware, add admin navigation, and extend role permissions with reservation read/write access, including for chefs.
- feat(modules): define financial core, Bookings, prep, and intelligence modules and add module entitlement records with grace-period timestamps; default Bookings to opt-in while keeping existing modules enabled.
- feat(chains): add Chain relationships and create a chain-of-one for new standalone restaurants or reuse the parent restaurant's chain when creating branches.
- feat(chef-actions): add weekly report action records with ownership, due dates, completion status, and verification outcomes; display a chef checklist and integrate action creation and prior-report verification into the reporting pipeline as non-fatal steps.
- feat(notifications): add owner and chef phone fields, expose E.164-validated chef phone settings, and integrate non-fatal WhatsApp chef briefings with weekly report delivery.
- feat(intake): replace the invoice upload placeholder with a restaurant-specific forwarding address, clipboard copying, and a manual scan link; expose the inbound address through the restaurant API and add an inbound email banner to purchases.
- feat(purchases): add single and bulk invoice scan modes, defaulting to the bulk review panel with support for up to 15 files.
- feat(recipes): integrate a revenue-ranked recipe fast-track panel with loading, error, and retry states, and configure onboarding to focus on the top 10 revenue items.
- feat(reports): allow readiness checks to proceed with a bootstrap warning when recipe coverage is below the minimum and purchases exist; expose bootstrap status in readiness results and generation error details.
- feat(insights): add a first-report benchmark comparison candidate using the restaurant concept's industry reference, confidence-gated amounts, directional guidance, and benchmark driver labels.
- feat(reports): display sales and recipe coverage gaps with suggested next steps, identify unavailable comparisons, and visually de-emphasize low-confidence narratives; clarify Quick Start copy.
- feat(email): expand owner report emails with headline variance, confidence, price and usage breakdowns, and the top two chef actions; add kitchen line-up and full-report links and a kitchen line-up call to action in chef emails.
- fix(intelligence): add a persistent HQ load error with retry, replace loading spinners with table skeletons, and provide explanatory empty states for HQ, ingredient trends, supplier scorecards, and Action Memory.
- refactor(ui): migrate invoice scan and recipe interview tables to shared shadcn table components.
- chore(validation): allow raw HTML tables in report PDF and invoice-processed email templates.
- test(permissions): cover chef reservation read/write access and module flag categories, naming, ordering, and defaults.
