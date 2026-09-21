# Independent modules with no mandatory core

Kitchen CFO started with financial intelligence as implicit core, but customers may buy only Bookings or only Prep. We decided every capability is a `module.*` entitlement checked per restaurant, with no hard dependency between modules; Bookings depends only on Restaurant + timezone.
