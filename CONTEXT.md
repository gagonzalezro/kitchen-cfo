# Kitchen CFO

Kitchen CFO is a restaurant operating system composed of independent optional modules scoped to each restaurant. Its Bookings context records and manages guest reservations without changing the financial-reporting domain.

## Modules

**Module**:
An independent product capability that can be enabled per restaurant (e.g. financialCore, bookings, prep, intelligence).
_Avoid_: feature, add-on, plan

**Plan**:
A commercial package that grants the right to one or more modules.
_Avoid_: tier, subscription, module

**Entitlement**:
The effective right of one restaurant to use one module, resolved from its plan plus overrides and grace.
_Avoid_: flag, permission, license

**Paywall**:
The payment screen shown when a restaurant has no entitlement to a module it tries to use.
_Avoid_: checkout, upgrade wall, billing block

## Chain

**Chain**:
The owner-level grouping that always exists, even for a single restaurant; new restaurants join it as branches without data migration.
_Avoid_: group, brand, account

**Branch**:
A single operating restaurant belonging to a chain, with its own ledger and capacity isolated by restaurantId.
_Avoid_: store, local, subsidiary

## Bookings

**Bookings module**:
An optional, restaurant-scoped product capability for accepting and managing guest reservations.
_Avoid_: global booking feature, booking add-on

**Reservation**:
A commitment for a defined party to attend one restaurant at a specified local date and time; it consumes that restaurant's bookable capacity.
_Avoid_: booking (when referring to the record), appointment, table

**Guest**:
The person making or holding a reservation, together with the contact details used to manage it.
_Avoid_: customer, diner, account

**Capacity slot**:
A restaurant-defined local time interval with a maximum number of guests that can be accepted, independent of a specific physical table.
_Avoid_: table availability, seat map

**Reservation agent**:
An automated representative that creates, changes, confirms, and cancels reservations only within the restaurant's published booking rules.
_Avoid_: chatbot, assistant

**Reservation ledger**:
The authoritative chronological record of reservations and their status changes for one restaurant.
_Avoid_: notebook, free-text log, calendar
